import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import ApprovalWorkflowModel from './models/ApprovalWorkflowModel.js';
import ApprovalInstanceModel from './models/ApprovalInstanceModel.js';
import ApprovalTaskModel from './models/ApprovalTaskModel.js';
import ApprovalActionModel from './models/ApprovalActionModel.js';
import RoleModel from '../users/models/RoleModel.js';
import {
  notifyUser,
  notifyRoleMembersByRoleId,
  notifyRoleMembersByCode,
} from '../notifications/notifications.service.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';

const APPROVER_TYPES = ['role', 'line_manager', 'named_user'];
const ACTIONS = ['approve', 'reject', 'return', 'cancel'];
const ACTION_TO_STATUS = { approve: 'approved', reject: 'rejected', return: 'returned', cancel: 'cancelled' };

// Entity modules register callbacks so the engine can update the target record.
const entityHandlers = new Map();

export function registerEntityHandler(entityType, handlers) {
  entityHandlers.set(entityType, handlers);
}

function handlerFor(entityType) {
  return entityHandlers.get(entityType) || {};
}

function formatDateTime(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function todayDateString() {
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

async function getCompanySettings(companyId, db) {
  const row = await db('company_settings').where({ company_id: companyId }).first();
  return parseJson(row?.settings) ?? {};
}

async function resolveRole(companyId, publicId, db) {
  if (!publicId) return null;
  const role = await RoleModel.findByPublicId(companyId, publicId, db);
  if (!role) throw new BadRequestError('Role not found in the active company');
  return role;
}

async function resolveCompanyMember(companyId, userPublicId, db) {
  if (!userPublicId) return null;
  const row = await db('company_memberships as cm')
    .join('users as u', 'cm.user_id', 'u.id')
    .where({
      'cm.company_id': companyId,
      'cm.is_active': true,
      'u.public_id': userPublicId,
      'u.is_active': true,
    })
    .select('u.id', 'u.public_id', 'u.email', 'u.first_name', 'u.last_name')
    .first();
  if (!row) throw new BadRequestError('User is not an active member of the active company');
  return row;
}

async function prepareSteps(companyId, steps, db) {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new BadRequestError('A workflow needs at least one step');
  }
  const prepared = [];
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (!APPROVER_TYPES.includes(step.approver_type)) {
      throw new BadRequestError('Invalid approver type');
    }
    const row = {
      step_order: index + 1,
      step_name: step.step_name,
      approver_type: step.approver_type,
      approver_role_id: null,
      approver_user_id: null,
      fallback_role_id: null,
      timeout_hours: step.timeout_hours ?? null,
      escalation_role_id: null,
    };

    if (step.approver_type === 'role') {
      const role = await resolveRole(companyId, step.approver_role_public_id, db);
      if (!role) throw new BadRequestError('A role step needs approver_role_public_id');
      row.approver_role_id = role.id;
    } else if (step.approver_type === 'named_user') {
      const user = await resolveCompanyMember(companyId, step.approver_user_public_id, db);
      if (!user) throw new BadRequestError('A named user step needs approver_user_public_id');
      row.approver_user_id = user.id;
    }

    const fallbackRole = await resolveRole(companyId, step.fallback_role_public_id, db);
    if (fallbackRole) row.fallback_role_id = fallbackRole.id;

    const escalationRole = await resolveRole(companyId, step.escalation_role_public_id, db);
    if (escalationRole) row.escalation_role_id = escalationRole.id;

    prepared.push(row);
  }
  return prepared;
}

function serializeStep(row) {
  return {
    public_id: row.public_id,
    step_order: row.step_order,
    step_name: row.step_name,
    approver_type: row.approver_type,
    approver_role: row.approver_role_public_id
      ? {
          public_id: row.approver_role_public_id,
          name: row.approver_role_name,
          code: row.approver_role_code,
        }
      : null,
    approver_user: row.approver_user_public_id
      ? {
          public_id: row.approver_user_public_id,
          email: row.approver_user_email,
          first_name: row.approver_user_first_name,
          last_name: row.approver_user_last_name,
        }
      : null,
    fallback_role: row.fallback_role_public_id
      ? { public_id: row.fallback_role_public_id, name: row.fallback_role_name }
      : null,
    escalation_role: row.escalation_role_public_id
      ? { public_id: row.escalation_role_public_id, name: row.escalation_role_name }
      : null,
    timeout_hours: row.timeout_hours,
  };
}

function serializeWorkflow(row, steps) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    entity_type: row.entity_type,
    version: row.version,
    description: row.description,
    is_active: !!row.is_active,
    created_at: row.created_at,
    steps: steps.map(serializeStep),
  };
}

// ── Workflow management ──────────────────────────────────────────────────────

export async function listWorkflows(companyId, { entity_type: entityType }) {
  const rows = await ApprovalWorkflowModel.listByCompany(companyId, { entityType });
  const result = [];
  for (const row of rows) {
    // eslint-disable-next-line no-await-in-loop
    const steps = await ApprovalWorkflowModel.getSteps(companyId, row.id);
    result.push(serializeWorkflow(row, steps));
  }
  return result;
}

export async function getWorkflow(companyId, publicId) {
  const workflow = await ApprovalWorkflowModel.findAnyByPublicId(companyId, publicId);
  if (!workflow) throw new NotFoundError('Approval workflow not found');
  const steps = await ApprovalWorkflowModel.getSteps(companyId, workflow.id);
  return serializeWorkflow(workflow, steps);
}

export async function createWorkflow(companyId, data) {
  const existing = await ApprovalWorkflowModel.findByCode(companyId, data.code);
  if (existing) {
    throw new ConflictError('Workflow code already exists; create a new version instead');
  }

  const createdPublicId = await knex.transaction(async (trx) => {
    const steps = await prepareSteps(companyId, data.steps, trx);
    const workflow = await ApprovalWorkflowModel.create(companyId, data, trx);
    for (const step of steps) {
      // eslint-disable-next-line no-await-in-loop
      await ApprovalWorkflowModel.addStep(companyId, workflow.id, step, trx);
    }
    return workflow.public_id;
  });

  return getWorkflow(companyId, createdPublicId);
}

export async function updateWorkflow(companyId, publicId, data) {
  const workflow = await ApprovalWorkflowModel.findAnyByPublicId(companyId, publicId);
  if (!workflow) throw new NotFoundError('Approval workflow not found');

  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.description !== undefined) payload.description = data.description;
  if (data.is_active !== undefined) payload.is_active = data.is_active;

  if (Object.keys(payload).length > 0) {
    await ApprovalWorkflowModel.update(companyId, publicId, payload);
  }
  return getWorkflow(companyId, publicId);
}

export async function createWorkflowVersion(companyId, publicId, data = {}) {
  const existing = await ApprovalWorkflowModel.findAnyByPublicId(companyId, publicId);
  if (!existing) throw new NotFoundError('Approval workflow not found');

  const existingSteps = await ApprovalWorkflowModel.getSteps(companyId, existing.id);

  const newPublicId = await knex.transaction(async (trx) => {
    let steps;
    if (data.steps) {
      steps = await prepareSteps(companyId, data.steps, trx);
    } else {
      steps = existingSteps.map((step) => ({
        step_order: step.step_order,
        step_name: step.step_name,
        approver_type: step.approver_type,
        approver_role_id: step.approver_role_id,
        approver_user_id: step.approver_user_id,
        fallback_role_id: step.fallback_role_id,
        timeout_hours: step.timeout_hours,
        escalation_role_id: step.escalation_role_id,
      }));
    }

    const created = await ApprovalWorkflowModel.createNewVersion(
      companyId,
      existing.code,
      {
        name: data.name || existing.name,
        entity_type: existing.entity_type,
        description: data.description ?? existing.description,
      },
      trx,
    );
    for (const step of steps) {
      // eslint-disable-next-line no-await-in-loop
      await ApprovalWorkflowModel.addStep(companyId, created.id, step, trx);
    }
    return created.public_id;
  });

  return getWorkflow(companyId, newPublicId);
}

// ── Approver resolution ──────────────────────────────────────────────────────

async function roleHasMemberOtherThan(companyId, roleId, excludedUserId, db) {
  if (!roleId) return false;
  const row = await db('membership_roles as mr')
    .join('company_memberships as cm', function () {
      this.on('mr.membership_id', 'cm.id').andOn('mr.company_id', 'cm.company_id');
    })
    .join('users as u', 'cm.user_id', 'u.id')
    .where({
      'mr.company_id': companyId,
      'mr.role_id': roleId,
      'cm.is_active': true,
      'u.is_active': true,
    })
    .whereNot('cm.user_id', excludedUserId)
    .first('u.id');
  return !!row;
}

async function findLineManagerUserId(companyId, requesterUserId, db) {
  const row = await db('employee_accounts as ea')
    .join('employee_assignments as a', function () {
      this.on('ea.employee_id', 'a.employee_id').andOn('ea.company_id', 'a.company_id');
    })
    .join('employee_accounts as mea', function () {
      this.on('a.reports_to_employee_id', 'mea.employee_id').andOn('a.company_id', 'mea.company_id');
    })
    .join('company_memberships as cm', function () {
      this.on('mea.user_id', 'cm.user_id').andOn('mea.company_id', 'cm.company_id');
    })
    .join('users as u', 'mea.user_id', 'u.id')
    .where({
      'ea.company_id': companyId,
      'ea.user_id': requesterUserId,
      'a.is_primary': true,
      'a.effective_to': null,
      'a.is_active': true,
      'cm.is_active': true,
      'u.is_active': true,
    })
    .select('mea.user_id')
    .first();
  if (!row || row.user_id === requesterUserId) return null;
  return row.user_id;
}

async function getFallbackRoleId(companyId, step, db) {
  if (step.fallback_role_id) return step.fallback_role_id;
  const settings = await getCompanySettings(companyId, db);
  const code = settings.approval_fallback_role_code || 'HR_ADMIN';
  const role = await db('roles')
    .where({ company_id: companyId, code, is_active: true })
    .first('id');
  return role?.id || null;
}

async function resolveApprover(companyId, step, requesterUserId, db) {
  if (step.approver_type === 'named_user') {
    if (step.approver_user_id && step.approver_user_id !== requesterUserId) {
      return { assigned_user_id: step.approver_user_id, assigned_role_id: null, blocked: false };
    }
  } else if (step.approver_type === 'line_manager') {
    const managerUserId = await findLineManagerUserId(companyId, requesterUserId, db);
    if (managerUserId) {
      return { assigned_user_id: managerUserId, assigned_role_id: null, blocked: false };
    }
  } else if (step.approver_type === 'role') {
    if (await roleHasMemberOtherThan(companyId, step.approver_role_id, requesterUserId, db)) {
      return { assigned_user_id: null, assigned_role_id: step.approver_role_id, blocked: false };
    }
  }

  // Self-approval is never allowed. Route to the fallback role instead.
  const fallbackRoleId = await getFallbackRoleId(companyId, step, db);
  if (await roleHasMemberOtherThan(companyId, fallbackRoleId, requesterUserId, db)) {
    return { assigned_user_id: null, assigned_role_id: fallbackRoleId, blocked: false };
  }
  return { assigned_user_id: null, assigned_role_id: null, blocked: true };
}

async function createTaskForStep(companyId, instance, step, db) {
  const resolved = await resolveApprover(companyId, step, instance.requested_by_user_id, db);
  const dueAt = step.timeout_hours
    ? formatDateTime(new Date(Date.now() + step.timeout_hours * 3600 * 1000))
    : null;

  const task = await ApprovalTaskModel.create(
    companyId,
    {
      instance_id: instance.id,
      step_id: step.id,
      assigned_user_id: resolved.assigned_user_id,
      assigned_role_id: resolved.assigned_role_id,
      status: resolved.blocked ? 'blocked' : 'pending',
      due_at: dueAt,
    },
    db,
  );

  const entityLabel = String(instance.entity_type || 'request').replace(/_/g, ' ');
  const reference = {
    reference_type: 'approval_instance',
    reference_id: instance.id,
    reference_public_id: instance.public_id,
  };
  if (resolved.blocked) {
    await notifyRoleMembersByCode(
      companyId,
      'HR_ADMIN',
      {
        title: 'Approval request is blocked',
        message: `A ${entityLabel} request has no eligible approver and needs HR attention.`,
        notification_type: 'approval_request',
        ...reference,
      },
      { excludeUserId: instance.requested_by_user_id },
      db,
    );
  } else if (resolved.assigned_user_id) {
    await notifyUser(
      companyId,
      resolved.assigned_user_id,
      {
        title: 'Approval request waiting for review',
        message: `A ${entityLabel} request is waiting for your review.`,
        notification_type: 'approval_request',
        ...reference,
      },
      db,
    );
  } else if (resolved.assigned_role_id) {
    await notifyRoleMembersByRoleId(
      companyId,
      resolved.assigned_role_id,
      {
        title: 'Approval request waiting for review',
        message: `A ${entityLabel} request is waiting for review.`,
        notification_type: 'approval_request',
        ...reference,
      },
      { excludeUserId: instance.requested_by_user_id },
      db,
    );
  }

  await db('approval_instances')
    .where({ company_id: companyId, id: instance.id })
    .update({ due_at: dueAt, updated_at: db.fn.now() });

  return task;
}

// ── Approval instance lifecycle ──────────────────────────────────────────────

/**
 * Create an approval instance and its first task. Pass the caller's
 * transaction as db when the submission is part of a larger write.
 */
export async function startInstance(
  companyId,
  { entityType, workflowCode, entityId, requestedByUserId, comments = null },
  db = knex,
) {
  let workflow;
  if (workflowCode) {
    workflow = await ApprovalWorkflowModel.findActiveByCode(companyId, workflowCode, db);
  } else {
    workflow = await ApprovalWorkflowModel.findActiveByEntityType(companyId, entityType, db);
  }
  if (!workflow) {
    throw new BadRequestError('No active approval workflow is configured for this request');
  }

  const steps = await ApprovalWorkflowModel.getSteps(companyId, workflow.id, db);
  if (steps.length === 0) {
    throw new BadRequestError('The approval workflow has no steps');
  }

  const instance = await ApprovalInstanceModel.create(
    companyId,
    {
      workflow_id: workflow.id,
      entity_type: entityType,
      entity_id: entityId,
      requested_by_user_id: requestedByUserId,
      current_step_id: steps[0].id,
    },
    db,
  );

  const task = await createTaskForStep(companyId, instance, steps[0], db);

  await ApprovalActionModel.create(
    companyId,
    {
      instance_id: instance.id,
      step_id: null,
      actor_user_id: requestedByUserId,
      action: 'submitted',
      comments,
    },
    db,
  );

  return { instance, task, blocked: task.status === 'blocked' };
}

async function getUserRoleIds(companyId, userId, db) {
  const rows = await db('membership_roles as mr')
    .join('company_memberships as cm', function () {
      this.on('mr.membership_id', 'cm.id').andOn('mr.company_id', 'cm.company_id');
    })
    .where({
      'mr.company_id': companyId,
      'cm.user_id': userId,
      'cm.is_active': true,
    })
    .select('mr.role_id');
  return rows.map((row) => row.role_id);
}

/**
 * Find which pending task the actor may act on for the current step.
 * Supports direct assignment, role assignment, and active delegation.
 */
async function findActableTask(companyId, instance, stepId, actorUserId, db) {
  const tasks = await ApprovalTaskModel.findPendingForStep(companyId, instance.id, stepId, db);
  if (tasks.length === 0) return { task: null, reason: 'no_task' };

  const isRequester = actorUserId === instance.requested_by_user_id;
  const roleIds = await getUserRoleIds(companyId, actorUserId, db);
  const today = todayDateString();

  for (const task of tasks) {
    let eligible = false;
    let delegatedFrom = null;

    if (task.assigned_user_id === actorUserId) {
      eligible = true;
    } else if (task.assigned_role_id && roleIds.includes(task.assigned_role_id)) {
      eligible = true;
    } else if (task.assigned_user_id) {
      const delegation = await db('approval_delegations')
        .where({
          company_id: companyId,
          delegator_user_id: task.assigned_user_id,
          delegate_user_id: actorUserId,
          is_active: true,
        })
        .andWhere('start_date', '<=', today)
        .andWhere('end_date', '>=', today)
        .andWhere(function () {
          this.whereNull('workflow_id').orWhere('workflow_id', instance.workflow_id);
        })
        .first();
      if (delegation) {
        eligible = true;
        delegatedFrom = task.assigned_user_id;
      }
    }

    if (eligible) {
      if (isRequester) return { task, reason: 'self_approval' };
      return { task, delegatedFrom };
    }
  }
  return { task: null, reason: 'not_assigned' };
}

async function notifyRequester(companyId, instance, status, db) {
  const entityLabel = String(instance.entity_type || 'request').replace(/_/g, ' ');
  const titles = {
    approved: 'Request approved',
    rejected: 'Request rejected',
    returned: 'Request returned for changes',
  };
  await notifyUser(
    companyId,
    instance.requested_by_user_id,
    {
      title: titles[status] || `Request ${status}`,
      message: `Your ${entityLabel} request was ${status}.`,
      notification_type: 'approval_action',
      reference_type: 'approval_instance',
      reference_id: instance.id,
      reference_public_id: instance.public_id,
    },
    db,
  );
}

export async function actOnInstance(companyId, instancePublicId, actorUser, { action, comments = null, canManage = false }) {
  if (!ACTIONS.includes(action)) throw new BadRequestError('Invalid approval action');

  const entityType = await knex.transaction(async (trx) => {
    const instance = await trx('approval_instances')
      .where({ company_id: companyId, public_id: instancePublicId })
      .forUpdate()
      .first();
    if (!instance) throw new NotFoundError('Approval request not found');

    const isRequester = actorUser.id === instance.requested_by_user_id;

    if (action === 'cancel') {
      if (!isRequester && !canManage) {
        throw new ForbiddenError('Only the requester can cancel this request');
      }
      if (instance.status !== 'pending') {
        throw new ConflictError('Only pending requests can be cancelled');
      }
      await ApprovalTaskModel.cancelPendingForInstance(companyId, instance.id, trx);
      await ApprovalActionModel.create(
        companyId,
        {
          instance_id: instance.id,
          step_id: null,
          actor_user_id: actorUser.id,
          action: 'cancelled',
          comments,
        },
        trx,
      );
      await ApprovalInstanceModel.updateStatus(companyId, instance.public_id, 'cancelled', null, trx);
      const handler = handlerFor(instance.entity_type);
      if (handler.onCancelled) {
        await handler.onCancelled(companyId, instance.entity_id, { instance, actorUserId: actorUser.id }, trx);
      }
      return instance.entity_type;
    }

    if (instance.status !== 'pending') {
      throw new ConflictError('This approval request is not pending');
    }
    if (!instance.current_step_id) {
      throw new ConflictError('This approval request has no active step');
    }

    const { task, delegatedFrom, reason } = await findActableTask(
      companyId,
      instance,
      instance.current_step_id,
      actorUser.id,
      trx,
    );
    if (reason === 'self_approval') {
      throw new ForbiddenError('Self-approval is not allowed');
    }
    if (!task) {
      throw new ForbiddenError('You are not an assigned approver for this step');
    }

    const status = ACTION_TO_STATUS[action];
    const taskUpdate = { acted_at: trx.fn.now() };
    if (delegatedFrom) taskUpdate.delegated_from_user_id = delegatedFrom;
    await ApprovalTaskModel.updateStatus(companyId, task.id, status, taskUpdate, trx);

    await ApprovalActionModel.create(
      companyId,
      {
        instance_id: instance.id,
        step_id: instance.current_step_id,
        actor_user_id: actorUser.id,
        action: status,
        comments,
      },
      trx,
    );

    const handler = handlerFor(instance.entity_type);

    if (action === 'approve') {
      const steps = await ApprovalWorkflowModel.getSteps(companyId, instance.workflow_id, trx);
      const currentStep = steps.find((step) => step.id === instance.current_step_id);
      const nextStep = steps.find((step) => step.step_order > (currentStep?.step_order ?? 0));

      if (nextStep) {
        await ApprovalInstanceModel.updateStatus(companyId, instance.public_id, 'pending', nextStep.id, trx);
        await createTaskForStep(companyId, instance, nextStep, trx);
      } else {
        await ApprovalInstanceModel.updateStatus(companyId, instance.public_id, 'approved', null, trx);
        if (handler.onApproved) {
          await handler.onApproved(
            companyId,
            instance.entity_id,
            { instance, actorUserId: actorUser.id, comments },
            trx,
          );
        }
        await notifyRequester(companyId, instance, 'approved', trx);
      }
    } else if (action === 'reject') {
      await ApprovalTaskModel.cancelPendingForStep(companyId, instance.id, instance.current_step_id, trx);
      await ApprovalInstanceModel.updateStatus(companyId, instance.public_id, 'rejected', null, trx);
      if (handler.onRejected) {
        await handler.onRejected(
          companyId,
          instance.entity_id,
          { instance, actorUserId: actorUser.id, comments },
          trx,
        );
      }
      await notifyRequester(companyId, instance, 'rejected', trx);
    } else if (action === 'return') {
      await ApprovalTaskModel.cancelPendingForStep(companyId, instance.id, instance.current_step_id, trx);
      await ApprovalInstanceModel.updateStatus(companyId, instance.public_id, 'returned', null, trx);
      if (handler.onReturned) {
        await handler.onReturned(
          companyId,
          instance.entity_id,
          { instance, actorUserId: actorUser.id, comments },
          trx,
        );
      }
      await notifyRequester(companyId, instance, 'returned', trx);
    }

    return instance.entity_type;
  });

  return getInstanceDetail(companyId, instancePublicId, { entityTypeHint: entityType });
}

function serializeInstanceRow(row, entityPublicId = null) {
  return {
    public_id: row.public_id,
    entity_type: row.entity_type,
    entity_public_id: entityPublicId,
    status: row.status,
    cycle_no: row.cycle_no,
    due_at: row.due_at,
    workflow: row.workflow_public_id
      ? {
          public_id: row.workflow_public_id,
          name: row.workflow_name,
          code: row.workflow_code,
        }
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

async function resolveEntityPublicId(companyId, entityType, entityId, db = knex) {
  const handler = handlerFor(entityType);
  if (!handler.getEntityPublicId) return null;
  try {
    return await handler.getEntityPublicId(companyId, entityId, db);
  } catch {
    return null;
  }
}

export async function listInstances(
  companyId,
  { page, pageSize, status, entity_type: entityType, mine, requestedByUserId },
) {
  const result = await ApprovalInstanceModel.listInstances(companyId, {
    page,
    pageSize,
    status,
    entityType,
    requestedByUserId,
  });

  const data = [];
  for (const row of result.data) {
    // eslint-disable-next-line no-await-in-loop
    const entityPublicId = await resolveEntityPublicId(companyId, row.entity_type, row.entity_id);
    data.push(serializeInstanceRow(row, entityPublicId));
  }
  return { data, pagination: result.pagination };
}

export async function getInstanceDetail(companyId, publicId, { entityTypeHint } = {}) {
  const row = await knex('approval_instances as i')
    .leftJoin('approval_workflows as w', 'i.workflow_id', 'w.id')
    .leftJoin('users as ru', 'i.requested_by_user_id', 'ru.id')
    .where({ 'i.company_id': companyId, 'i.public_id': publicId })
    .select(
      'i.id',
      'i.public_id',
      'i.workflow_id',
      'i.entity_type',
      'i.entity_id',
      'i.status',
      'i.cycle_no',
      'i.due_at',
      'i.current_step_id',
      'i.created_at',
      'i.updated_at',
      'w.public_id as workflow_public_id',
      'w.name as workflow_name',
      'w.code as workflow_code',
      'ru.public_id as requester_public_id',
      'ru.first_name as requester_first_name',
      'ru.last_name as requester_last_name',
    )
    .first();
  if (!row) throw new NotFoundError('Approval request not found');

  const entityPublicId = await resolveEntityPublicId(companyId, row.entity_type, row.entity_id);
  const [actions, tasks] = await Promise.all([
    ApprovalActionModel.listByInstance(companyId, row.id),
    ApprovalTaskModel.listByInstance(companyId, row.id),
  ]);

  return {
    ...serializeInstanceRow(row, entityPublicId),
    actions: actions.map((action) => ({
      action: action.action,
      comments: action.comments,
      step_name: action.step_name ?? null,
      actor: action.actor_first_name
        ? { first_name: action.actor_first_name, last_name: action.actor_last_name }
        : null,
      acted_at: action.acted_at,
    })),
    tasks: tasks.map((task) => ({
      public_id: task.public_id,
      step: task.step_public_id
        ? { public_id: task.step_public_id, step_order: task.step_order, step_name: task.step_name }
        : null,
      status: task.status,
      assigned_user: task.assigned_user_public_id
        ? {
            public_id: task.assigned_user_public_id,
            first_name: task.assigned_user_first_name,
            last_name: task.assigned_user_last_name,
          }
        : null,
      assigned_role: task.assigned_role_public_id
        ? {
            public_id: task.assigned_role_public_id,
            name: task.assigned_role_name,
            code: task.assigned_role_code,
          }
        : null,
      due_at: task.due_at,
      acted_at: task.acted_at,
    })),
  };
}

export async function listPendingForActor(companyId, userId, { page, pageSize }) {
  const today = todayDateString();
  const roleIds = await getUserRoleIds(companyId, userId, knex);

  const query = knex('approval_instances as i')
    .leftJoin('approval_workflows as w', 'i.workflow_id', 'w.id')
    .leftJoin('users as ru', 'i.requested_by_user_id', 'ru.id')
    .where({
      'i.company_id': companyId,
      'i.status': 'pending',
    })
    .where('i.requested_by_user_id', '<>', userId)
    .whereExists(function () {
      this.select(knex.raw(1))
        .from('approval_tasks as t')
        .where('t.company_id', companyId)
        .where('t.status', 'pending')
        .whereRaw('t.instance_id = i.id')
        .whereRaw('t.step_id = i.current_step_id')
        .andWhere(function () {
          this.where('t.assigned_user_id', userId);
          if (roleIds.length > 0) this.orWhereIn('t.assigned_role_id', roleIds);
          this.orWhereExists(function () {
            this.select(knex.raw(1))
              .from('approval_delegations as d')
              .where('d.company_id', companyId)
              .where('d.is_active', true)
              .where('d.delegate_user_id', userId)
              .whereRaw('d.delegator_user_id = t.assigned_user_id')
              .andWhere('d.start_date', '<=', today)
              .andWhere('d.end_date', '>=', today)
              .andWhere(function () {
                this.whereNull('d.workflow_id').orWhereRaw('d.workflow_id = i.workflow_id');
              });
          });
        });
    });

  const countRow = await query.clone().count('i.id as total').first();
  const total = Number(countRow.total);

  const rows = await query
    .select(
      'i.id',
      'i.public_id',
      'i.entity_type',
      'i.entity_id',
      'i.status',
      'i.cycle_no',
      'i.due_at',
      'i.created_at',
      'i.updated_at',
      'w.public_id as workflow_public_id',
      'w.name as workflow_name',
      'w.code as workflow_code',
      'ru.public_id as requester_public_id',
      'ru.first_name as requester_first_name',
      'ru.last_name as requester_last_name',
    )
    .orderBy('i.created_at', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const data = [];
  for (const row of rows) {
    // eslint-disable-next-line no-await-in-loop
    const entityPublicId = await resolveEntityPublicId(companyId, row.entity_type, row.entity_id);
    data.push(serializeInstanceRow(row, entityPublicId));
  }

  return {
    data,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

// ── Delegations ──────────────────────────────────────────────────────────────

export async function listDelegations(companyId, { page, pageSize, userId }) {
  const query = knex('approval_delegations as d')
    .leftJoin('users as del', 'd.delegator_user_id', 'del.id')
    .leftJoin('users as dt', 'd.delegate_user_id', 'dt.id')
    .leftJoin('approval_workflows as w', 'd.workflow_id', 'w.id')
    .where('d.company_id', companyId)
    .where('d.is_active', true);

  if (userId) {
    query.andWhere(function () {
      this.where('d.delegator_user_id', userId).orWhere('d.delegate_user_id', userId);
    });
  }

  const countRow = await query.clone().count('d.id as total').first();
  const total = Number(countRow.total);

  const rows = await query
    .select(
      'd.public_id',
      'd.start_date',
      'd.end_date',
      'd.created_at',
      'del.public_id as delegator_public_id',
      'del.first_name as delegator_first_name',
      'del.last_name as delegator_last_name',
      'dt.public_id as delegate_public_id',
      'dt.first_name as delegate_first_name',
      'dt.last_name as delegate_last_name',
      'w.public_id as workflow_public_id',
      'w.name as workflow_name',
    )
    .orderBy('d.created_at', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    data: rows.map((row) => ({
      public_id: row.public_id,
      delegator: {
        public_id: row.delegator_public_id,
        first_name: row.delegator_first_name,
        last_name: row.delegator_last_name,
      },
      delegate: {
        public_id: row.delegate_public_id,
        first_name: row.delegate_first_name,
        last_name: row.delegate_last_name,
      },
      workflow: row.workflow_public_id
        ? { public_id: row.workflow_public_id, name: row.workflow_name }
        : null,
      start_date: row.start_date,
      end_date: row.end_date,
      created_at: row.created_at,
    })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function createDelegation(companyId, actorUser, data, { canManage = false } = {}) {
  if (data.end_date < data.start_date) {
    throw new BadRequestError('End date must be on or after start date');
  }

  let delegatorId = actorUser.id;
  if (data.delegator_user_public_id && data.delegator_user_public_id !== actorUser.public_id) {
    if (!canManage) throw new ForbiddenError('You can only delegate your own approval authority');
    const delegator = await resolveCompanyMember(companyId, data.delegator_user_public_id, knex);
    delegatorId = delegator.id;
  }
  const delegate = await resolveCompanyMember(companyId, data.delegate_user_public_id, knex);
  if (delegate.id === delegatorId) throw new BadRequestError('A user cannot delegate to themselves');

  let workflowId = null;
  if (data.workflow_public_id) {
    const workflow = await ApprovalWorkflowModel.findAnyByPublicId(companyId, data.workflow_public_id);
    if (!workflow) throw new BadRequestError('Approval workflow not found in the active company');
    workflowId = workflow.id;
  }

  const publicId = crypto.randomUUID();
  await knex('approval_delegations').insert({
    public_id: publicId,
    company_id: companyId,
    delegator_user_id: delegatorId,
    delegate_user_id: delegate.id,
    workflow_id: workflowId,
    start_date: data.start_date,
    end_date: data.end_date,
    is_active: true,
  });

  return {
    public_id: publicId,
    delegator_user_public_id: data.delegator_user_public_id || actorUser.public_id || null,
    delegate_user_public_id: delegate.public_id,
    workflow_public_id: data.workflow_public_id || null,
    start_date: data.start_date,
    end_date: data.end_date,
  };
}

export async function deactivateDelegation(companyId, publicId, actorUser) {
  const existing = await knex('approval_delegations')
    .where({ company_id: companyId, public_id: publicId, is_active: true })
    .first();
  if (!existing) throw new NotFoundError('Delegation not found');
  if (existing.delegator_user_id !== actorUser.id) {
    throw new ForbiddenError('Only the delegator can remove this delegation');
  }
  await knex('approval_delegations')
    .where({ company_id: companyId, id: existing.id })
    .update({ is_active: false, updated_at: knex.fn.now() });
  return { public_id: publicId, is_active: false };
}
