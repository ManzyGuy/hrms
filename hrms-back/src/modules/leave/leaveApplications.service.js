import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import EmployeeModel from '../employees/models/EmployeeModel.js';
import { startInstance, actOnInstance } from '../approvals/approvals.service.js';
import { lockBalanceRow, postLedgerEntry, withDeadlockRetry } from './leaveLedger.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';

const HOLIDAY_LEAVE_TYPES = ['full', 'first_half', 'second_half'];

function round2(value) {
  return Number(Number(value || 0).toFixed(2));
}

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function parseJson(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function getLeaveSettings(companyId, db) {
  const row = await db('company_settings').where({ company_id: companyId }).first();
  const settings = parseJson(row?.settings) ?? {};
  const workingDays = Array.isArray(settings.leave_working_days)
    ? settings.leave_working_days.map(Number).filter((day) => day >= 1 && day <= 7)
    : [1, 2, 3, 4, 5];
  return {
    workingDays: new Set(workingDays),
    countPublicHolidays: !!settings.leave_count_public_holidays,
  };
}

async function loadHolidayKeys(companyId, startDate, endDate, db) {
  const rows = await db('public_holidays')
    .where({ company_id: companyId, is_active: true })
    .andWhere(function () {
      this.where('is_recurring', true).orWhere(function () {
        this.where('holiday_date', '>=', startDate).andWhere('holiday_date', '<=', endDate);
      });
    })
    .select('holiday_date', 'is_recurring');

  const keys = new Set();
  for (const row of rows) {
    const date = String(row.holiday_date).slice(0, 10);
    if (!row.is_recurring) {
      keys.add(date);
    } else {
      // Recurring holidays repeat every year on the same month and day.
      keys.add(date.slice(5, 10));
    }
  }
  return keys;
}

function dayKey(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Count working days between two dates (inclusive), excluding the configured
 * non-working weekdays and public holidays, with half-day support.
 * Company settings: leave_working_days (ISO weekdays, default Mon-Fri),
 * leave_count_public_holidays (default false).
 */
export async function calculateLeaveDays(
  companyId,
  { start_date: startDate, end_date: endDate, start_day_type: startDayType = 'full', end_day_type: endDayType = 'full' },
  db = knex,
) {
  if (!HOLIDAY_LEAVE_TYPES.includes(startDayType) || !HOLIDAY_LEAVE_TYPES.includes(endDayType)) {
    throw new BadRequestError('Day type must be full, first_half or second_half');
  }
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new BadRequestError('Invalid dates');
  }
  if (end < start) throw new BadRequestError('End date must be on or after start date');

  const sameDay = startDate === endDate;
  if (sameDay && startDayType !== endDayType && startDayType !== 'full' && endDayType !== 'full') {
    throw new BadRequestError('Choose one half-day option for a single-day application');
  }

  const { workingDays, countPublicHolidays } = await getLeaveSettings(companyId, db);
  const holidays = countPublicHolidays ? new Set() : await loadHolidayKeys(companyId, startDate, endDate, db);

  const isWorkingDay = (date) => {
    const jsDay = date.getUTCDay();
    const isoDay = jsDay === 0 ? 7 : jsDay;
    if (!workingDays.has(isoDay)) return false;
    const key = dayKey(date);
    if (holidays.has(key) || holidays.has(key.slice(5, 10))) return false;
    return true;
  };

  let days = 0;
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    if (isWorkingDay(d)) days += 1;
  }
  if (days === 0) throw new BadRequestError('The selected dates contain no working days');

  if (sameDay) {
    return startDayType !== 'full' || endDayType !== 'full' ? 0.5 : 1;
  }

  if (startDayType !== 'full' && isWorkingDay(start)) days -= 0.5;
  if (endDayType !== 'full' && isWorkingDay(end)) days -= 0.5;
  if (days <= 0) throw new BadRequestError('The selected dates contain no working days');

  return round2(days);
}

// ── Serialization and queries ────────────────────────────────────────────────

function applicationQuery(db = knex) {
  return db('leave_applications as la')
    .join('employees as e', function () {
      this.on('la.employee_id', 'e.id').andOn('la.company_id', 'e.company_id');
    })
    .join('leave_types as lt', function () {
      this.on('la.leave_type_id', 'lt.id').andOn('la.company_id', 'lt.company_id');
    })
    .join('approval_instances as i', 'la.approval_instance_id', 'i.id')
    .leftJoin('employees as cov', function () {
      this.on('la.covering_employee_id', 'cov.id').andOn('la.company_id', 'cov.company_id');
    })
    .select(
      'la.id',
      'la.public_id',
      'la.employee_id',
      'la.leave_type_id',
      'la.approval_instance_id',
      'la.start_date',
      'la.end_date',
      'la.start_day_type',
      'la.end_day_type',
      'la.total_days',
      'la.reason',
      'la.status',
      'la.created_at',
      'la.updated_at',
      'e.public_id as employee_public_id',
      'e.employee_number',
      'e.first_name as employee_first_name',
      'e.last_name as employee_last_name',
      'lt.public_id as leave_type_public_id',
      'lt.name as leave_type_name',
      'lt.code as leave_type_code',
      'lt.is_paid as leave_type_is_paid',
      'i.public_id as approval_instance_public_id',
      'i.status as approval_status',
      'i.requested_by_user_id',
      'cov.public_id as covering_public_id',
      'cov.first_name as covering_first_name',
      'cov.last_name as covering_last_name',
    );
}

function serializeApplication(row) {
  return {
    public_id: row.public_id,
    employee: {
      public_id: row.employee_public_id,
      employee_number: row.employee_number,
      first_name: row.employee_first_name,
      last_name: row.employee_last_name,
    },
    leave_type: {
      public_id: row.leave_type_public_id,
      name: row.leave_type_name,
      code: row.leave_type_code,
      is_paid: !!row.leave_type_is_paid,
    },
    start_date: row.start_date,
    end_date: row.end_date,
    start_day_type: row.start_day_type,
    end_day_type: row.end_day_type,
    total_days: round2(row.total_days),
    reason: row.reason ?? null,
    covering_employee: row.covering_public_id
      ? {
          public_id: row.covering_public_id,
          first_name: row.covering_first_name,
          last_name: row.covering_last_name,
        }
      : null,
    status: row.status,
    approval_instance: {
      public_id: row.approval_instance_public_id,
      status: row.approval_status,
    },
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function isApproverForInstance(companyId, instanceId, userId, db = knex) {
  const roleRows = await db('membership_roles as mr')
    .join('company_memberships as cm', function () {
      this.on('mr.membership_id', 'cm.id').andOn('mr.company_id', 'cm.company_id');
    })
    .where({ 'mr.company_id': companyId, 'cm.user_id': userId, 'cm.is_active': true })
    .select('mr.role_id');
  const roleIds = roleRows.map((row) => row.role_id);

  const task = await db('approval_tasks')
    .where({
      company_id: companyId,
      instance_id: instanceId,
      assigned_user_id: userId,
    })
    .first('id');
  if (task) return true;
  if (roleIds.length === 0) return false;
  const roleTask = await db('approval_tasks')
    .where({ company_id: companyId, instance_id: instanceId })
    .whereIn('assigned_role_id', roleIds)
    .first('id');
  return !!roleTask;
}

export async function resolveOwnEmployee(companyId, userId, db = knex) {
  const employee = await EmployeeModel.findByLinkedUser(companyId, userId, db);
  if (!employee) throw new ForbiddenError('No employee record is linked to your user account');
  return employee;
}

export async function listApplications(
  companyId,
  {
    page = 1,
    pageSize = 25,
    status,
    employeeId,
    employeePublicId,
    leaveTypePublicId,
    from,
    to,
  } = {},
) {
  const base = applicationQuery().where('la.company_id', companyId);
  if (status) base.where('la.status', status);
  if (employeeId) base.where('la.employee_id', employeeId);
  if (employeePublicId) base.where('e.public_id', employeePublicId);
  if (leaveTypePublicId) base.where('lt.public_id', leaveTypePublicId);
  if (from) base.where('la.end_date', '>=', from);
  if (to) base.where('la.start_date', '<=', to);

  const countRow = await base.clone().clearSelect().clearOrder().count('la.id as total').first();
  const total = Number(countRow.total);

  const rows = await base
    .orderBy('la.created_at', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    data: rows.map(serializeApplication),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function getApplication(companyId, publicId, actorUser, { canViewAll = false } = {}) {
  const row = await applicationQuery()
    .where({ 'la.company_id': companyId, 'la.public_id': publicId })
    .first();
  if (!row) throw new NotFoundError('Leave application not found');

  if (!canViewAll) {
    const isRequester = row.requested_by_user_id === actorUser.id;
    if (!isRequester) {
      const canView = await isApproverForInstance(companyId, row.approval_instance_id, actorUser.id);
      if (!canView) throw new ForbiddenError('You can only view your own leave applications');
    }
  }

  return serializeApplication(row);
}

// ── Submission ───────────────────────────────────────────────────────────────

async function lockAndValidate(trx, companyId, employee, data, leaveType) {
  const lockedEmployee = await trx('employees')
    .where({ company_id: companyId, id: employee.id, is_active: true })
    .forUpdate()
    .first();
  if (!lockedEmployee) throw new NotFoundError('Employee not found');

  const overlap = await trx('leave_applications')
    .where({ company_id: companyId, employee_id: employee.id })
    .whereIn('status', ['pending', 'approved'])
    .andWhere('start_date', '<=', data.end_date)
    .andWhere('end_date', '>=', data.start_date)
    .first('public_id');
  if (overlap) {
    throw new ConflictError('An overlapping leave application already exists for these dates');
  }

  const blackout = await trx('leave_blackout_periods')
    .where({ company_id: companyId, is_active: true })
    .andWhere(function () {
      this.whereNull('leave_type_id').orWhere('leave_type_id', leaveType.id);
    })
    .andWhere('start_date', '<=', data.end_date)
    .andWhere('end_date', '>=', data.start_date)
    .first();
  if (blackout) {
    throw new BadRequestError(`Leave is not allowed in this period: ${blackout.reason}`);
  }

  const totalDays = await calculateLeaveDays(companyId, data, trx);

  const allocation = await trx('employee_leave_allocations')
    .where({
      company_id: companyId,
      employee_id: employee.id,
      leave_type_id: leaveType.id,
      is_active: true,
    })
    .andWhere('cycle_start_date', '<=', data.start_date)
    .andWhere('cycle_end_date', '>=', data.end_date)
    .orderBy('cycle_start_date', 'desc')
    .forUpdate()
    .first();
  if (!allocation) {
    throw new BadRequestError('No leave allocation covers these dates; contact HR');
  }

  const balance = await lockBalanceRow(companyId, allocation, trx);
  if (!leaveType.allows_negative_balance && round2(balance.available_days) < totalDays) {
    throw new BadRequestError('Insufficient leave balance');
  }

  return { totalDays, allocation, balance };
}

async function linkSupportingDocument(trx, companyId, employeeId, document) {
  if (!document) return;
  const existing = await trx('employee_documents')
    .where({ company_id: companyId, employee_id: employeeId, document_id: document.id })
    .first('id');
  if (!existing) {
    await trx('employee_documents').insert({
      public_id: crypto.randomUUID(),
      company_id: companyId,
      employee_id: employeeId,
      document_id: document.id,
      is_active: true,
    });
  }
}

export async function submitApplication(companyId, actorUser, data, { canManage = false } = {}) {
  if (data.end_date < data.start_date) {
    throw new BadRequestError('End date must be on or after start date');
  }

  let employee;
  if (data.employee_public_id && canManage) {
    employee = await EmployeeModel.findByPublicId(companyId, data.employee_public_id);
    if (!employee) throw new BadRequestError('Employee not found in the active company');
  } else {
    employee = await resolveOwnEmployee(companyId, actorUser.id);
  }

  const leaveType = await knex('leave_types')
    .where({ company_id: companyId, public_id: data.leave_type_public_id, is_active: true })
    .first();
  if (!leaveType) throw new BadRequestError('Leave type not found in the active company');

  let supportingDocument = null;
  if (data.supporting_document_public_id) {
    supportingDocument = await knex('documents')
      .where({ company_id: companyId, public_id: data.supporting_document_public_id, is_active: true })
      .first();
    if (!supportingDocument) throw new BadRequestError('Supporting document not found in the active company');
    if (supportingDocument.upload_status !== 'available') {
      throw new BadRequestError('Supporting document is not available');
    }
  }
  if (leaveType.requires_supporting_document && !supportingDocument) {
    throw new BadRequestError('This leave type needs a supporting document');
  }

  let coveringEmployee = null;
  if (data.covering_employee_public_id) {
    coveringEmployee = await EmployeeModel.findByPublicId(companyId, data.covering_employee_public_id);
    if (!coveringEmployee) throw new BadRequestError('Covering employee not found in the active company');
    if (coveringEmployee.id === employee.id) {
      throw new BadRequestError('The covering colleague cannot be the applicant');
    }
  }

  const payload = {
    start_date: data.start_date,
    end_date: data.end_date,
    start_day_type: data.start_day_type || 'full',
    end_day_type: data.end_day_type || 'full',
  };

  const createdPublicId = await withDeadlockRetry(() =>
    knex.transaction(async (trx) => {
      const { totalDays, allocation, balance } = await lockAndValidate(
        trx,
        companyId,
        employee,
        payload,
        leaveType,
      );
      await linkSupportingDocument(trx, companyId, employee.id, supportingDocument);

      const { instance } = await startInstance(
        companyId,
        {
          entityType: 'leave_application',
          workflowCode: 'LEAVE_APPROVAL',
          entityId: 0,
          requestedByUserId: actorUser.id,
          comments: data.reason ?? null,
        },
        trx,
      );

      const publicId = crypto.randomUUID();
      const [applicationId] = await trx('leave_applications').insert({
        public_id: publicId,
        company_id: companyId,
        employee_id: employee.id,
        leave_type_id: leaveType.id,
        approval_instance_id: instance.id,
        start_date: payload.start_date,
        end_date: payload.end_date,
        start_day_type: payload.start_day_type,
        end_day_type: payload.end_day_type,
        total_days: totalDays,
        reason: data.reason ?? null,
        covering_employee_id: coveringEmployee?.id ?? null,
        status: 'pending',
        is_active: true,
      });

      await trx('approval_instances')
        .where({ company_id: companyId, id: instance.id })
        .update({ entity_id: applicationId, updated_at: trx.fn.now() });

      await postLedgerEntry(
        companyId,
        allocation,
        balance,
        {
          leave_application_id: applicationId,
          transaction_type: 'hold',
          days: -totalDays,
          transaction_date: todayString(),
          reference_type: 'leave_application',
          reference_id: applicationId,
          comments: `Hold for leave application ${publicId}`,
          idempotency_key: `hold:${instance.id}`,
          created_by_user_id: actorUser.id,
        },
        trx,
      );

      return publicId;
    }),
  );

  return getApplication(companyId, createdPublicId, actorUser, { canViewAll: true });
}

export async function resubmitApplication(companyId, publicId, actorUser, data = {}) {
  const existing = await applicationQuery()
    .where({ 'la.company_id': companyId, 'la.public_id': publicId })
    .first();
  if (!existing) throw new NotFoundError('Leave application not found');
  if (existing.requested_by_user_id !== actorUser.id) {
    throw new ForbiddenError('Only the requester can resubmit this application');
  }
  if (existing.status !== 'returned') {
    throw new BadRequestError('Only returned applications can be resubmitted');
  }

  const payload = {
    start_date: data.start_date ?? existing.start_date,
    end_date: data.end_date ?? existing.end_date,
    start_day_type: data.start_day_type ?? existing.start_day_type,
    end_day_type: data.end_day_type ?? existing.end_day_type,
  };
  if (payload.end_date < payload.start_date) {
    throw new BadRequestError('End date must be on or after start date');
  }
  const reason = data.reason !== undefined ? data.reason : existing.reason;

  const leaveType = await knex('leave_types')
    .where({ company_id: companyId, id: existing.leave_type_id })
    .first();
  const employee = await EmployeeModel.findById(companyId, existing.employee_id);

  await withDeadlockRetry(() =>
    knex.transaction(async (trx) => {
      const { totalDays, allocation, balance } = await lockAndValidate(
        trx,
        companyId,
        employee,
        payload,
        leaveType,
      );

      const { instance } = await startInstance(
        companyId,
        {
          entityType: 'leave_application',
          workflowCode: 'LEAVE_APPROVAL',
          entityId: existing.id,
          requestedByUserId: actorUser.id,
          comments: reason ?? null,
        },
        trx,
      );

      await trx('leave_applications')
        .where({ company_id: companyId, id: existing.id })
        .update({
          approval_instance_id: instance.id,
          start_date: payload.start_date,
          end_date: payload.end_date,
          start_day_type: payload.start_day_type,
          end_day_type: payload.end_day_type,
          total_days: totalDays,
          reason: reason ?? null,
          status: 'pending',
          updated_at: trx.fn.now(),
        });

      await postLedgerEntry(
        companyId,
        allocation,
        balance,
        {
          leave_application_id: existing.id,
          transaction_type: 'hold',
          days: -totalDays,
          transaction_date: todayString(),
          reference_type: 'leave_application',
          reference_id: existing.id,
          comments: `Hold for resubmitted leave application ${publicId}`,
          idempotency_key: `hold:${instance.id}`,
          created_by_user_id: actorUser.id,
        },
        trx,
      );
    }),
  );

  return getApplication(companyId, publicId, actorUser, { canViewAll: true });
}

export async function cancelApplication(
  companyId,
  publicId,
  actorUser,
  { comments = null, canManage = false } = {},
) {
  const row = await applicationQuery()
    .where({ 'la.company_id': companyId, 'la.public_id': publicId })
    .first();
  if (!row) throw new NotFoundError('Leave application not found');
  if (row.requested_by_user_id !== actorUser.id && !canManage) {
    throw new ForbiddenError('Only the requester can cancel this leave application');
  }

  await actOnInstance(companyId, row.approval_instance_public_id, actorUser, {
    action: 'cancel',
    comments,
    canManage,
  });

  return getApplication(companyId, publicId, actorUser, { canViewAll: true });
}
