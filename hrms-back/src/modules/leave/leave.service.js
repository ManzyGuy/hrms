import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import EmployeeModel from '../employees/models/EmployeeModel.js';
import { lockBalanceRow, postLedgerEntry, withDeadlockRetry } from './leaveLedger.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';

function round2(value) {
  return Number(Number(value || 0).toFixed(2));
}

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function assertDateRange(startDate, endDate, message = 'End date must be on or after start date') {
  if (endDate < startDate) throw new BadRequestError(message);
}

// ── Leave types ──────────────────────────────────────────────────────────────

function serializeLeaveType(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    is_paid: !!row.is_paid,
    allows_negative_balance: !!row.allows_negative_balance,
    requires_supporting_document: !!row.requires_supporting_document,
    is_active: !!row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listLeaveTypes(companyId, { includeInactive = false } = {}) {
  const query = knex('leave_types').where({ company_id: companyId });
  if (!includeInactive) query.where('is_active', true);
  const rows = await query.orderBy('name');
  return rows.map(serializeLeaveType);
}

export async function createLeaveType(companyId, data) {
  const existing = await knex('leave_types')
    .where({ company_id: companyId, code: data.code })
    .first('id');
  if (existing) throw new ConflictError('Leave type code already exists');

  const [id] = await knex('leave_types').insert({
    public_id: crypto.randomUUID(),
    company_id: companyId,
    name: data.name,
    code: data.code,
    is_paid: data.is_paid ?? true,
    allows_negative_balance: data.allows_negative_balance ?? false,
    requires_supporting_document: data.requires_supporting_document ?? false,
    is_active: true,
  });
  return serializeLeaveType(await knex('leave_types').where({ company_id: companyId, id }).first());
}

export async function updateLeaveType(companyId, publicId, data) {
  const row = await knex('leave_types').where({ company_id: companyId, public_id: publicId }).first();
  if (!row) throw new NotFoundError('Leave type not found');

  const payload = {};
  for (const field of [
    'name',
    'is_paid',
    'allows_negative_balance',
    'requires_supporting_document',
    'is_active',
  ]) {
    if (data[field] !== undefined) payload[field] = data[field];
  }
  if (Object.keys(payload).length > 0) {
    await knex('leave_types')
      .where({ company_id: companyId, id: row.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }
  const updated = await knex('leave_types').where({ company_id: companyId, id: row.id }).first();
  return serializeLeaveType(updated);
}

export async function deactivateLeaveType(companyId, publicId) {
  const row = await knex('leave_types').where({ company_id: companyId, public_id: publicId }).first();
  if (!row) throw new NotFoundError('Leave type not found');
  await knex('leave_types')
    .where({ company_id: companyId, id: row.id })
    .update({ is_active: false, updated_at: knex.fn.now() });
  return serializeLeaveType(await knex('leave_types').where({ company_id: companyId, id: row.id }).first());
}

// ── Leave policies ───────────────────────────────────────────────────────────

function serializeEntitlement(row) {
  return {
    public_id: row.public_id,
    leave_type: {
      public_id: row.leave_type_public_id,
      name: row.leave_type_name,
      code: row.leave_type_code,
    },
    entitlement_days: Number(row.entitlement_days),
    accrual_type: row.accrual_type,
    accrual_rate: row.accrual_rate === null ? null : Number(row.accrual_rate),
    max_carry_forward_days: Number(row.max_carry_forward_days),
    carry_forward_expiry_months: row.carry_forward_expiry_months,
    is_active: !!row.is_active,
  };
}

async function loadEntitlements(companyId, policyIds, db = knex) {
  if (policyIds.length === 0) return new Map();
  const rows = await db('leave_policy_entitlements as e')
    .join('leave_types as lt', function () {
      this.on('e.leave_type_id', 'lt.id').andOn('e.company_id', 'lt.company_id');
    })
    .where('e.company_id', companyId)
    .where('e.is_active', true)
    .whereIn('e.leave_policy_id', policyIds)
    .select(
      'e.*',
      'lt.public_id as leave_type_public_id',
      'lt.name as leave_type_name',
      'lt.code as leave_type_code',
    )
    .orderBy('lt.name');
  const byPolicy = new Map();
  for (const row of rows) {
    if (!byPolicy.has(row.leave_policy_id)) byPolicy.set(row.leave_policy_id, []);
    byPolicy.get(row.leave_policy_id).push(serializeEntitlement(row));
  }
  return byPolicy;
}

function serializePolicy(row, entitlements = []) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    description: row.description ?? null,
    is_active: !!row.is_active,
    entitlements,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listPolicies(companyId, { includeInactive = false } = {}) {
  const query = knex('leave_policies').where({ company_id: companyId });
  if (!includeInactive) query.where('is_active', true);
  const rows = await query.orderBy('name');
  const entitlements = await loadEntitlements(companyId, rows.map((row) => row.id));
  return rows.map((row) => serializePolicy(row, entitlements.get(row.id) || []));
}

export async function getPolicy(companyId, publicId) {
  const row = await knex('leave_policies').where({ company_id: companyId, public_id: publicId }).first();
  if (!row) throw new NotFoundError('Leave policy not found');
  const entitlements = await loadEntitlements(companyId, [row.id]);
  return serializePolicy(row, entitlements.get(row.id) || []);
}

async function resolveLeaveTypeRow(companyId, publicId, db) {
  const row = await db('leave_types')
    .where({ company_id: companyId, public_id: publicId })
    .first();
  if (!row || !row.is_active) throw new BadRequestError('Leave type not found in the active company');
  return row;
}

async function upsertEntitlements(companyId, policyId, entitlements, trx) {
  const seenTypeIds = new Set();
  for (const item of entitlements) {
    // eslint-disable-next-line no-await-in-loop
    const leaveType = await resolveLeaveTypeRow(companyId, item.leave_type_public_id, trx);
    if (seenTypeIds.has(leaveType.id)) {
      throw new BadRequestError('Each leave type can appear only once in a policy');
    }
    seenTypeIds.add(leaveType.id);

    const payload = {
      entitlement_days: round2(item.entitlement_days),
      accrual_type: item.accrual_type || 'upfront',
      accrual_rate: item.accrual_rate ?? null,
      max_carry_forward_days: round2(item.max_carry_forward_days ?? 0),
      carry_forward_expiry_months: item.carry_forward_expiry_months ?? null,
      is_active: true,
    };
    // eslint-disable-next-line no-await-in-loop
    const existing = await trx('leave_policy_entitlements')
      .where({ company_id: companyId, leave_policy_id: policyId, leave_type_id: leaveType.id })
      .first();
    if (existing) {
      // eslint-disable-next-line no-await-in-loop
      await trx('leave_policy_entitlements')
        .where({ company_id: companyId, id: existing.id })
        .update({ ...payload, updated_at: trx.fn.now() });
    } else {
      // eslint-disable-next-line no-await-in-loop
      await trx('leave_policy_entitlements').insert({
        public_id: crypto.randomUUID(),
        company_id: companyId,
        leave_policy_id: policyId,
        leave_type_id: leaveType.id,
        ...payload,
      });
    }
  }

  // Soft-deactivate entitlements that are no longer part of the policy.
  const query = trx('leave_policy_entitlements')
    .where({ company_id: companyId, leave_policy_id: policyId, is_active: true });
  if (seenTypeIds.size > 0) query.whereNotIn('leave_type_id', [...seenTypeIds]);
  await query.update({ is_active: false, updated_at: trx.fn.now() });
}

export async function createPolicy(companyId, data) {
  const existing = await knex('leave_policies')
    .where({ company_id: companyId, code: data.code })
    .first('id');
  if (existing) throw new ConflictError('Leave policy code already exists');

  const publicId = crypto.randomUUID();
  await knex.transaction(async (trx) => {
    const [policyId] = await trx('leave_policies').insert({
      public_id: publicId,
      company_id: companyId,
      name: data.name,
      code: data.code,
      description: data.description ?? null,
      is_active: true,
    });
    if (data.entitlements && data.entitlements.length > 0) {
      await upsertEntitlements(companyId, policyId, data.entitlements, trx);
    }
  });
  return getPolicy(companyId, publicId);
}

export async function updatePolicy(companyId, publicId, data) {
  const row = await knex('leave_policies').where({ company_id: companyId, public_id: publicId }).first();
  if (!row) throw new NotFoundError('Leave policy not found');

  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.description !== undefined) payload.description = data.description;
  if (data.is_active !== undefined) payload.is_active = data.is_active;

  await knex.transaction(async (trx) => {
    if (Object.keys(payload).length > 0) {
      await trx('leave_policies')
        .where({ company_id: companyId, id: row.id })
        .update({ ...payload, updated_at: trx.fn.now() });
    }
    if (data.entitlements !== undefined) {
      await upsertEntitlements(companyId, row.id, data.entitlements, trx);
    }
  });
  return getPolicy(companyId, publicId);
}

export async function deactivatePolicy(companyId, publicId) {
  const row = await knex('leave_policies').where({ company_id: companyId, public_id: publicId }).first();
  if (!row) throw new NotFoundError('Leave policy not found');
  await knex('leave_policies')
    .where({ company_id: companyId, id: row.id })
    .update({ is_active: false, updated_at: knex.fn.now() });
  return getPolicy(companyId, publicId);
}

// ── Public holidays ──────────────────────────────────────────────────────────

function serializeHoliday(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    holiday_date: row.holiday_date,
    is_recurring: !!row.is_recurring,
    description: row.description ?? null,
    is_active: !!row.is_active,
  };
}

export async function listPublicHolidays(companyId, { includeInactive = false } = {}) {
  const query = knex('public_holidays').where({ company_id: companyId });
  if (!includeInactive) query.where('is_active', true);
  const rows = await query.orderBy('holiday_date');
  return rows.map(serializeHoliday);
}

export async function createPublicHoliday(companyId, data) {
  const existing = await knex('public_holidays')
    .where({ company_id: companyId, holiday_date: data.holiday_date })
    .first('id');
  if (existing) throw new ConflictError('A public holiday already exists on this date');

  const [id] = await knex('public_holidays').insert({
    public_id: crypto.randomUUID(),
    company_id: companyId,
    name: data.name,
    holiday_date: data.holiday_date,
    is_recurring: data.is_recurring ?? false,
    description: data.description ?? null,
    is_active: true,
  });
  return serializeHoliday(await knex('public_holidays').where({ company_id: companyId, id }).first());
}

export async function updatePublicHoliday(companyId, publicId, data) {
  const row = await knex('public_holidays').where({ company_id: companyId, public_id: publicId }).first();
  if (!row) throw new NotFoundError('Public holiday not found');

  const payload = {};
  for (const field of ['name', 'holiday_date', 'is_recurring', 'description', 'is_active']) {
    if (data[field] !== undefined) payload[field] = data[field];
  }
  if (payload.holiday_date && payload.holiday_date !== row.holiday_date) {
    const clash = await knex('public_holidays')
      .where({ company_id: companyId, holiday_date: payload.holiday_date })
      .whereNot('id', row.id)
      .first('id');
    if (clash) throw new ConflictError('A public holiday already exists on this date');
  }
  if (Object.keys(payload).length > 0) {
    await knex('public_holidays')
      .where({ company_id: companyId, id: row.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }
  return serializeHoliday(await knex('public_holidays').where({ company_id: companyId, id: row.id }).first());
}

export async function deactivatePublicHoliday(companyId, publicId) {
  const row = await knex('public_holidays').where({ company_id: companyId, public_id: publicId }).first();
  if (!row) throw new NotFoundError('Public holiday not found');
  await knex('public_holidays')
    .where({ company_id: companyId, id: row.id })
    .update({ is_active: false, updated_at: knex.fn.now() });
  return serializeHoliday(await knex('public_holidays').where({ company_id: companyId, id: row.id }).first());
}

// ── Blackout periods ─────────────────────────────────────────────────────────

function serializeBlackout(row) {
  return {
    public_id: row.public_id,
    leave_type: row.leave_type_public_id
      ? { public_id: row.leave_type_public_id, name: row.leave_type_name }
      : null,
    start_date: row.start_date,
    end_date: row.end_date,
    reason: row.reason,
    is_active: !!row.is_active,
  };
}

function blackoutQuery(db = knex) {
  return db('leave_blackout_periods as bp')
    .leftJoin('leave_types as lt', function () {
      this.on('bp.leave_type_id', 'lt.id').andOn('bp.company_id', 'lt.company_id');
    })
    .select(
      'bp.*',
      'lt.public_id as leave_type_public_id',
      'lt.name as leave_type_name',
    );
}

export async function listBlackoutPeriods(companyId, { includeInactive = false } = {}) {
  const query = blackoutQuery().where('bp.company_id', companyId);
  if (!includeInactive) query.where('bp.is_active', true);
  const rows = await query.orderBy('bp.start_date', 'desc');
  return rows.map(serializeBlackout);
}

async function resolveOptionalLeaveType(companyId, publicId, db) {
  if (!publicId) return null;
  const row = await db('leave_types').where({ company_id: companyId, public_id: publicId }).first();
  if (!row) throw new BadRequestError('Leave type not found in the active company');
  return row;
}

export async function createBlackoutPeriod(companyId, data) {
  assertDateRange(data.start_date, data.end_date);
  const leaveType = await resolveOptionalLeaveType(companyId, data.leave_type_public_id, knex);
  const [id] = await knex('leave_blackout_periods').insert({
    public_id: crypto.randomUUID(),
    company_id: companyId,
    leave_type_id: leaveType?.id ?? null,
    start_date: data.start_date,
    end_date: data.end_date,
    reason: data.reason,
    is_active: true,
  });
  const row = await blackoutQuery().where({ 'bp.company_id': companyId, 'bp.id': id }).first();
  return serializeBlackout(row);
}

export async function updateBlackoutPeriod(companyId, publicId, data) {
  const row = await knex('leave_blackout_periods')
    .where({ company_id: companyId, public_id: publicId })
    .first();
  if (!row) throw new NotFoundError('Blackout period not found');

  const payload = {};
  if (data.start_date !== undefined) payload.start_date = data.start_date;
  if (data.end_date !== undefined) payload.end_date = data.end_date;
  if (data.reason !== undefined) payload.reason = data.reason;
  if (data.is_active !== undefined) payload.is_active = data.is_active;
  if (data.leave_type_public_id !== undefined) {
    const leaveType = await resolveOptionalLeaveType(companyId, data.leave_type_public_id, knex);
    payload.leave_type_id = leaveType?.id ?? null;
  }
  const finalStart = payload.start_date ?? row.start_date;
  const finalEnd = payload.end_date ?? row.end_date;
  assertDateRange(finalStart, finalEnd);

  if (Object.keys(payload).length > 0) {
    await knex('leave_blackout_periods')
      .where({ company_id: companyId, id: row.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }
  const updated = await blackoutQuery()
    .where({ 'bp.company_id': companyId, 'bp.id': row.id })
    .first();
  return serializeBlackout(updated);
}

export async function deactivateBlackoutPeriod(companyId, publicId) {
  const row = await knex('leave_blackout_periods')
    .where({ company_id: companyId, public_id: publicId })
    .first();
  if (!row) throw new NotFoundError('Blackout period not found');
  await knex('leave_blackout_periods')
    .where({ company_id: companyId, id: row.id })
    .update({ is_active: false, updated_at: knex.fn.now() });
  const updated = await blackoutQuery()
    .where({ 'bp.company_id': companyId, 'bp.id': row.id })
    .first();
  return serializeBlackout(updated);
}

// ── Allocations ──────────────────────────────────────────────────────────────

function serializeAllocation(row) {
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
    },
    cycle_start_date: row.cycle_start_date,
    cycle_end_date: row.cycle_end_date,
    balance: {
      allocated_days: round2(row.allocated_days),
      accrued_days: round2(row.accrued_days),
      carried_forward_days: round2(row.carried_forward_days),
      pending_days: round2(row.pending_days),
      taken_days: round2(row.taken_days),
      available_days: round2(row.available_days),
    },
    created_at: row.created_at,
  };
}

function allocationQuery(db = knex) {
  return db('employee_leave_allocations as al')
    .join('employees as e', function () {
      this.on('al.employee_id', 'e.id').andOn('al.company_id', 'e.company_id');
    })
    .join('leave_types as lt', function () {
      this.on('al.leave_type_id', 'lt.id').andOn('al.company_id', 'lt.company_id');
    })
    .leftJoin('leave_balances as b', function () {
      this.on('b.company_id', 'al.company_id')
        .andOn('b.employee_id', 'al.employee_id')
        .andOn('b.leave_type_id', 'al.leave_type_id')
        .andOn('b.cycle_start_date', 'al.cycle_start_date');
    })
    .select(
      'al.*',
      'e.public_id as employee_public_id',
      'e.employee_number',
      'e.first_name as employee_first_name',
      'e.last_name as employee_last_name',
      'lt.public_id as leave_type_public_id',
      'lt.name as leave_type_name',
      'lt.code as leave_type_code',
      'b.allocated_days',
      'b.accrued_days',
      'b.carried_forward_days',
      'b.pending_days',
      'b.taken_days',
      'b.available_days',
    );
}

export async function getAllocation(companyId, publicId) {
  const row = await allocationQuery().where({ 'al.company_id': companyId, 'al.public_id': publicId }).first();
  if (!row) throw new NotFoundError('Leave allocation not found');
  return serializeAllocation(row);
}

export async function listAllocations(
  companyId,
  { page = 1, pageSize = 25, employeeId, employeePublicId, leaveTypePublicId, includeInactive = false } = {},
) {
  const base = allocationQuery()
    .where('al.company_id', companyId)
    .where('e.is_active', true);
  if (!includeInactive) base.where('al.is_active', true);
  if (employeeId) base.where('al.employee_id', employeeId);
  if (employeePublicId) base.where('e.public_id', employeePublicId);
  if (leaveTypePublicId) base.where('lt.public_id', leaveTypePublicId);

  const countRow = await base.clone().clearSelect().clearOrder().count('al.id as total').first();
  const total = Number(countRow.total);

  const rows = await base
    .orderBy('al.created_at', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    data: rows.map(serializeAllocation),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

async function createAllocationInTransaction(
  companyId,
  { employee, leaveType, cycleStart, cycleEnd, entitlementDays, entitlementId },
  actorUserId,
  trx,
) {
  const lockedEmployee = await trx('employees')
    .where({ company_id: companyId, id: employee.id, is_active: true })
    .forUpdate()
    .first();
  if (!lockedEmployee) throw new NotFoundError('Employee not found');

  const existing = await trx('employee_leave_allocations')
    .where({
      company_id: companyId,
      employee_id: employee.id,
      leave_type_id: leaveType.id,
      cycle_start_date: cycleStart,
    })
    .first('public_id');
  if (existing) {
    throw new ConflictError('An allocation already exists for this employee, leave type and cycle start date');
  }

  const publicId = crypto.randomUUID();
  const [allocationId] = await trx('employee_leave_allocations').insert({
    public_id: publicId,
    company_id: companyId,
    employee_id: employee.id,
    leave_type_id: leaveType.id,
    leave_policy_entitlement_id: entitlementId ?? null,
    cycle_start_date: cycleStart,
    cycle_end_date: cycleEnd,
    is_active: true,
  });
  const allocation = await trx('employee_leave_allocations')
    .where({ company_id: companyId, id: allocationId })
    .first();
  const balance = await lockBalanceRow(companyId, allocation, trx);
  await postLedgerEntry(
    companyId,
    allocation,
    balance,
    {
      transaction_type: 'allocation',
      days: entitlementDays,
      transaction_date: cycleStart,
      reference_type: 'employee_leave_allocation',
      reference_id: allocation.id,
      comments: 'Initial leave allocation',
      idempotency_key: `allocation:${publicId}`,
      created_by_user_id: actorUserId,
    },
    trx,
  );
  return publicId;
}

export async function createAllocation(companyId, data, actorUserId) {
  assertDateRange(data.cycle_start_date, data.cycle_end_date, 'Cycle end date must be on or after cycle start date');
  const employee = await EmployeeModel.findByPublicId(companyId, data.employee_public_id);
  if (!employee) throw new BadRequestError('Employee not found in the active company');
  const leaveType = await resolveLeaveTypeRow(companyId, data.leave_type_public_id, knex);

  let entitlementDays;
  let entitlementId = null;
  if (data.entitlement_days !== undefined && data.entitlement_days !== null) {
    entitlementDays = round2(data.entitlement_days);
  } else if (data.leave_policy_public_id) {
    const policy = await knex('leave_policies')
      .where({ company_id: companyId, public_id: data.leave_policy_public_id })
      .first();
    if (!policy) throw new BadRequestError('Leave policy not found in the active company');
    const entitlement = await knex('leave_policy_entitlements')
      .where({
        company_id: companyId,
        leave_policy_id: policy.id,
        leave_type_id: leaveType.id,
        is_active: true,
      })
      .first();
    if (!entitlement) {
      throw new BadRequestError('The leave policy has no entitlement for this leave type');
    }
    entitlementDays = round2(entitlement.entitlement_days);
    entitlementId = entitlement.id;
  } else {
    throw new BadRequestError('Provide entitlement_days or a leave_policy_public_id with this leave type');
  }

  const publicId = await withDeadlockRetry(() =>
    knex.transaction((trx) =>
      createAllocationInTransaction(
        companyId,
        {
          employee,
          leaveType,
          cycleStart: data.cycle_start_date,
          cycleEnd: data.cycle_end_date,
          entitlementDays,
          entitlementId,
        },
        actorUserId,
        trx,
      ),
    ),
  );
  return getAllocation(companyId, publicId);
}

export async function applyPolicy(companyId, data, actorUserId) {
  assertDateRange(data.cycle_start_date, data.cycle_end_date, 'Cycle end date must be on or after cycle start date');
  const employee = await EmployeeModel.findByPublicId(companyId, data.employee_public_id);
  if (!employee) throw new BadRequestError('Employee not found in the active company');
  const policy = await knex('leave_policies')
    .where({ company_id: companyId, public_id: data.policy_public_id, is_active: true })
    .first();
  if (!policy) throw new BadRequestError('Leave policy not found in the active company');

  const entitlements = await knex('leave_policy_entitlements as e')
    .join('leave_types as lt', function () {
      this.on('e.leave_type_id', 'lt.id').andOn('e.company_id', 'lt.company_id');
    })
    .where({ 'e.company_id': companyId, 'e.leave_policy_id': policy.id, 'e.is_active': true, 'lt.is_active': true })
    .select(
      'e.id',
      'e.leave_type_id',
      'e.entitlement_days',
      'lt.public_id as leave_type_public_id',
    );

  const created = [];
  const skipped = [];
  for (const entitlement of entitlements) {
    // eslint-disable-next-line no-await-in-loop
    const existing = await knex('employee_leave_allocations')
      .where({
        company_id: companyId,
        employee_id: employee.id,
        leave_type_id: entitlement.leave_type_id,
        cycle_start_date: data.cycle_start_date,
      })
      .first('public_id');
    if (existing) {
      skipped.push({ leave_type_public_id: entitlement.leave_type_public_id, reason: 'allocation_exists' });
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const leaveType = await knex('leave_types').where({ company_id: companyId, id: entitlement.leave_type_id }).first();
    // eslint-disable-next-line no-await-in-loop
    const publicId = await withDeadlockRetry(() =>
      knex.transaction((trx) =>
        createAllocationInTransaction(
          companyId,
          {
            employee,
            leaveType,
            cycleStart: data.cycle_start_date,
            cycleEnd: data.cycle_end_date,
            entitlementDays: round2(entitlement.entitlement_days),
            entitlementId: entitlement.id,
          },
          actorUserId,
          trx,
        ),
      ),
    );
    // eslint-disable-next-line no-await-in-loop
    created.push(await getAllocation(companyId, publicId));
  }

  return { policy: { public_id: policy.public_id, name: policy.name }, created, skipped };
}

export async function postAdjustment(companyId, allocationPublicId, data, actorUserId) {
  const amount = round2(data.days);
  if (!Number.isFinite(amount) || amount === 0) {
    throw new BadRequestError('Adjustment days must be a non-zero number');
  }
  if (!data.reason || !data.reason.trim()) {
    throw new BadRequestError('A reason is required for a leave balance adjustment');
  }
  const transactionDate = data.transaction_date || todayString();

  await withDeadlockRetry(() =>
    knex.transaction(async (trx) => {
      const allocation = await trx('employee_leave_allocations')
        .where({ company_id: companyId, public_id: allocationPublicId })
        .first();
      if (!allocation) throw new NotFoundError('Leave allocation not found');

      // Lock order: employee row, then balance row (SDS 10.5).
      await trx('employees')
        .where({ company_id: companyId, id: allocation.employee_id })
        .forUpdate()
        .first();
      const lockedAllocation = await trx('employee_leave_allocations')
        .where({ company_id: companyId, id: allocation.id })
        .forUpdate()
        .first();
      const balance = await lockBalanceRow(companyId, lockedAllocation, trx);

      await postLedgerEntry(
        companyId,
        lockedAllocation,
        balance,
        {
          transaction_type: 'adjustment',
          days: amount,
          transaction_date: transactionDate,
          reference_type: 'manual_adjustment',
          reference_id: lockedAllocation.id,
          comments: data.reason.trim(),
          created_by_user_id: actorUserId,
        },
        trx,
      );
    }),
  );

  return getAllocation(companyId, allocationPublicId);
}

export async function listLedger(companyId, allocationPublicId, actorUser, { canManageAll = false } = {}) {
  const allocation = await knex('employee_leave_allocations as al')
    .join('employees as e', function () {
      this.on('al.employee_id', 'e.id').andOn('al.company_id', 'e.company_id');
    })
    .where({ 'al.company_id': companyId, 'al.public_id': allocationPublicId })
    .select('al.*', 'e.public_id as employee_public_id')
    .first();
  if (!allocation) throw new NotFoundError('Leave allocation not found');

  if (!canManageAll) {
    const own = await knex('employee_accounts')
      .where({ company_id: companyId, employee_id: allocation.employee_id, user_id: actorUser.id })
      .first('id');
    if (!own) throw new ForbiddenError('You can only view your own leave ledger');
  }

  const rows = await knex('leave_transactions as t')
    .leftJoin('users as u', 't.created_by_user_id', 'u.id')
    .leftJoin('leave_applications as la', function () {
      this.on('t.leave_application_id', 'la.id').andOn('t.company_id', 'la.company_id');
    })
    .where({ 't.company_id': companyId, 't.leave_allocation_id': allocation.id })
    .select(
      't.transaction_type',
      't.transaction_date',
      't.days',
      't.balance_after',
      't.reference_type',
      't.comments',
      't.created_at',
      'u.public_id as created_by_public_id',
      'u.first_name as created_by_first_name',
      'u.last_name as created_by_last_name',
      'la.public_id as application_public_id',
    )
    // Ledger rows are listed in posting order; balance_after follows that order.
    .orderBy('t.id', 'asc');

  const ledger = rows.map((row) => ({
    transaction_type: row.transaction_type,
    transaction_date: row.transaction_date,
    days: round2(row.days),
    balance_after: round2(row.balance_after),
    reference_type: row.reference_type ?? null,
    application_public_id: row.application_public_id ?? null,
    comments: row.comments ?? null,
    created_by: row.created_by_public_id
      ? {
          public_id: row.created_by_public_id,
          first_name: row.created_by_first_name,
          last_name: row.created_by_last_name,
        }
      : null,
    created_at: row.created_at,
  }));

  return {
    allocation: {
      public_id: allocation.public_id,
      employee_public_id: allocation.employee_public_id,
      cycle_start_date: allocation.cycle_start_date,
      cycle_end_date: allocation.cycle_end_date,
    },
    ledger,
  };
}

// ── Balances ─────────────────────────────────────────────────────────────────

function serializeBalance(row) {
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
    leave_allocation_public_id: row.allocation_public_id ?? null,
    cycle_start_date: row.cycle_start_date,
    cycle_end_date: row.cycle_end_date,
    allocated_days: round2(row.allocated_days),
    accrued_days: round2(row.accrued_days),
    carried_forward_days: round2(row.carried_forward_days),
    pending_days: round2(row.pending_days),
    taken_days: round2(row.taken_days),
    available_days: round2(row.available_days),
    updated_at: row.updated_at,
  };
}

export async function listBalances(
  companyId,
  { page = 1, pageSize = 25, employeeId, employeePublicId, leaveTypePublicId } = {},
) {
  const base = knex('leave_balances as b')
    .join('employees as e', function () {
      this.on('b.employee_id', 'e.id').andOn('b.company_id', 'e.company_id');
    })
    .join('leave_types as lt', function () {
      this.on('b.leave_type_id', 'lt.id').andOn('b.company_id', 'lt.company_id');
    })
    .leftJoin('employee_leave_allocations as al', function () {
      this.on('b.leave_allocation_id', 'al.id').andOn('b.company_id', 'al.company_id');
    })
    .where({ 'b.company_id': companyId, 'b.is_active': true, 'e.is_active': true });
  if (employeeId) base.where('b.employee_id', employeeId);
  if (employeePublicId) base.where('e.public_id', employeePublicId);
  if (leaveTypePublicId) base.where('lt.public_id', leaveTypePublicId);

  const countRow = await base.clone().count('b.id as total').first();
  const total = Number(countRow.total);

  const rows = await base
    .select(
      'b.*',
      'e.public_id as employee_public_id',
      'e.employee_number',
      'e.first_name as employee_first_name',
      'e.last_name as employee_last_name',
      'lt.public_id as leave_type_public_id',
      'lt.name as leave_type_name',
      'lt.code as leave_type_code',
      'lt.is_paid as leave_type_is_paid',
      'al.public_id as allocation_public_id',
    )
    .orderBy('e.last_name')
    .orderBy('e.first_name')
    .orderBy('lt.name')
    .orderBy('b.cycle_start_date', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    data: rows.map(serializeBalance),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}
