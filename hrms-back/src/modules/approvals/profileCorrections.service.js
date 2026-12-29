import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import ApprovalInstanceModel from '../approvals/models/ApprovalInstanceModel.js';
import { startInstance } from '../approvals/approvals.service.js';
import EmployeeModel from '../employees/models/EmployeeModel.js';
import { PROFILE_FIELDS } from '../employees/employees.service.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { validateProposal } from './profileCorrection.effects.js';

const ENTITY_TYPE = 'profile_correction_request';
const WORKFLOW_CODE = 'PROFILE_CORRECTION';

function serializeRequest(row) {
  return {
    public_id: row.public_id,
    employee: {
      public_id: row.employee_public_id,
      employee_number: row.employee_number,
      first_name: row.employee_first_name,
      last_name: row.employee_last_name,
    },
    field_name: row.field_name,
    current_value: row.current_value,
    proposed_value: row.proposed_value,
    reason: row.reason,
    status: row.status,
    approval_instance: row.approval_instance_public_id
      ? { public_id: row.approval_instance_public_id, status: row.approval_status }
      : null,
    requested_by: row.requester_public_id
      ? {
          public_id: row.requester_public_id,
          first_name: row.requester_first_name,
          last_name: row.requester_last_name,
        }
      : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

const baseQuery = (db = knex) =>
  db('profile_correction_requests as r')
    .join('employees as e', function () {
      this.on('r.employee_id', 'e.id').andOn('r.company_id', 'e.company_id');
    })
    .join('approval_instances as i', 'r.approval_instance_id', 'i.id')
    .join('users as u', 'r.requested_by_user_id', 'u.id')
    .select(
      'r.id',
      'r.public_id',
      'r.field_name',
      'r.current_value',
      'r.proposed_value',
      'r.reason',
      'r.status',
      'r.created_at',
      'r.updated_at',
      'e.public_id as employee_public_id',
      'e.employee_number',
      'e.first_name as employee_first_name',
      'e.last_name as employee_last_name',
      'i.public_id as approval_instance_public_id',
      'i.status as approval_status',
      'u.public_id as requester_public_id',
      'u.first_name as requester_first_name',
      'u.last_name as requester_last_name',
      'r.requested_by_user_id',
    );

export async function listProfileCorrections(
  companyId,
  { page, pageSize, status, requestedByUserId },
) {
  const query = baseQuery().where('r.company_id', companyId);
  if (status) query.where('r.status', status);
  if (requestedByUserId) query.where('r.requested_by_user_id', requestedByUserId);

  const countRow = await query.clone().clearSelect().clearOrder().count('r.id as total').first();
  const total = Number(countRow.total);

  const rows = await query
    .orderBy('r.created_at', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    data: rows.map(serializeRequest),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

async function requireRequest(companyId, publicId) {
  const row = await baseQuery().where({ 'r.company_id': companyId, 'r.public_id': publicId }).first();
  if (!row) throw new NotFoundError('Profile correction request not found');
  return row;
}

export async function getProfileCorrection(companyId, publicId, actorUser, { canReadAll }) {
  const row = await requireRequest(companyId, publicId);
  if (!canReadAll && row.requested_by_user_id !== actorUser.id) {
    throw new ForbiddenError();
  }
  return serializeRequest(row);
}

async function resolveEmployeeForActor(companyId, actorUser, employeePublicId, { canManage }) {
  if (employeePublicId) {
    const employee = await EmployeeModel.findByPublicId(companyId, employeePublicId);
    if (!employee) throw new BadRequestError('Employee not found in the active company');
    if (!canManage) {
      const own = await knex('employee_accounts')
        .where({ company_id: companyId, employee_id: employee.id, user_id: actorUser.id })
        .first('id');
      if (!own) throw new ForbiddenError('You can only request corrections for your own record');
    }
    return employee;
  }
  const ownEmployee = await EmployeeModel.findByLinkedUser(companyId, actorUser.id);
  if (!ownEmployee) {
    throw new BadRequestError('No employee record is linked to your user account');
  }
  return ownEmployee;
}

export async function createProfileCorrection(
  companyId,
  actorUser,
  data,
  { canManage = false } = {},
) {
  const employee = await resolveEmployeeForActor(companyId, actorUser, data.employee_public_id, {
    canManage,
  });

  if (!PROFILE_FIELDS.includes(data.field_name)) {
    throw new BadRequestError(
      `field_name must be one of: ${PROFILE_FIELDS.join(', ')}`,
    );
  }
  const proposed = validateProposal(data.field_name, data.proposed_value);
  const currentValue = employee[data.field_name] ?? null;

  const createdPublicId = await knex.transaction(async (trx) => {
    // Create the approval instance first with a placeholder entity id, then
    // attach the request row and point the instance at it.
    const { instance } = await startInstance(
      companyId,
      {
        entityType: ENTITY_TYPE,
        workflowCode: WORKFLOW_CODE,
        entityId: 0,
        requestedByUserId: actorUser.id,
        comments: data.reason,
      },
      trx,
    );

    const publicId = crypto.randomUUID();
    const [requestId] = await trx('profile_correction_requests').insert({
      public_id: publicId,
      company_id: companyId,
      employee_id: employee.id,
      requested_by_user_id: actorUser.id,
      approval_instance_id: instance.id,
      field_name: data.field_name,
      current_value: currentValue === null || currentValue === undefined ? null : String(currentValue),
      proposed_value: proposed === null ? '' : String(proposed),
      reason: data.reason,
      status: 'pending',
      is_active: true,
    });

    await trx('approval_instances')
      .where({ company_id: companyId, id: instance.id })
      .update({ entity_id: requestId, updated_at: trx.fn.now() });

    return publicId;
  });

  return getProfileCorrection(companyId, createdPublicId, actorUser, { canReadAll: true });
}

export async function resubmitProfileCorrection(companyId, publicId, actorUser, data = {}) {
  const existing = await knex('profile_correction_requests')
    .where({ company_id: companyId, public_id: publicId })
    .first();
  if (!existing) throw new NotFoundError('Profile correction request not found');
  if (existing.requested_by_user_id !== actorUser.id) {
    throw new ForbiddenError('Only the requester can resubmit this request');
  }
  if (existing.status !== 'returned') {
    throw new BadRequestError('Only returned requests can be resubmitted');
  }

  const proposed =
    data.proposed_value !== undefined
      ? validateProposal(existing.field_name, data.proposed_value)
      : existing.proposed_value;
  const reason = data.reason !== undefined ? data.reason : existing.reason;

  await knex.transaction(async (trx) => {
    const { instance } = await startInstance(
      companyId,
      {
        entityType: ENTITY_TYPE,
        workflowCode: WORKFLOW_CODE,
        entityId: existing.id,
        requestedByUserId: actorUser.id,
        comments: reason,
      },
      trx,
    );

    await trx('profile_correction_requests')
      .where({ company_id: companyId, id: existing.id })
      .update({
        approval_instance_id: instance.id,
        proposed_value: proposed === null ? '' : String(proposed),
        reason,
        status: 'pending',
        updated_at: trx.fn.now(),
      });
  });

  return getProfileCorrection(companyId, publicId, actorUser, { canReadAll: true });
}

export { ENTITY_TYPE as PROFILE_CORRECTION_ENTITY_TYPE, WORKFLOW_CODE as PROFILE_CORRECTION_WORKFLOW_CODE };
