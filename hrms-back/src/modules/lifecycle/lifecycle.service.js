import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';

function parseJson(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function toDateString(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

async function requireEmployee(companyId, publicId, db = knex) {
  const employee = await db('employees')
    .where({ company_id: companyId, public_id: publicId })
    .first();
  if (!employee) throw new NotFoundError('Employee not found');
  return employee;
}

async function requireEmploymentRecord(companyId, employeeId, publicId, db = knex) {
  const record = await db('employment_records')
    .where({ company_id: companyId, employee_id: employeeId, public_id: publicId })
    .first();
  if (!record) throw new NotFoundError('Employment record not found');
  return record;
}

async function resolveReference(companyId, table, publicId, required = true, db = knex) {
  if (publicId === null || publicId === undefined) {
    if (required) throw new BadRequestError(`Missing reference for ${table}`);
    return null;
  }
  const row = await db(table).where({ company_id: companyId, public_id: publicId, is_active: true }).first();
  if (!row) {
    if (required) throw new BadRequestError('Referenced record not found in the active company');
    return null;
  }
  return row;
}

// ── Lifecycle events ─────────────────────────────────────────────────────────

export async function listLifecycleEvents(companyId, employeePublicId) {
  const employee = await knex('employees').where({ company_id: companyId, public_id: employeePublicId }).first();
  if (!employee) throw new NotFoundError('Employee not found');
  const rows = await knex('employee_lifecycle_events')
    .where({ company_id: companyId, employee_id: employee.id })
    .orderBy('effective_date', 'desc')
    .orderBy('id', 'desc');
  return rows.map((row) => ({
    public_id: row.public_id,
    event_type: row.event_type,
    effective_date: toDateString(row.effective_date),
    actor_user_id: row.actor_user_id,
    approval_instance_public_id: null,
    details: parseJson(row.details),
    notes: row.notes,
    created_at: row.created_at,
  }));
}

export async function writeLifecycleEvent(companyId, data, db = knex) {
  const publicId = crypto.randomUUID();
  await db('employee_lifecycle_events').insert({
    public_id: publicId,
    company_id: companyId,
    employee_id: data.employee_id,
    employment_record_id: data.employment_record_id,
    event_type: data.event_type,
    effective_date: data.effective_date,
    actor_user_id: data.actor_user_id,
    approval_instance_id: data.approval_instance_id || null,
    details: data.details ? JSON.stringify(data.details) : null,
    notes: data.notes || null,
  });
  return publicId;
}

// ── Onboarding templates ─────────────────────────────────────────────────────

export async function listOnboardingTemplates(companyId) {
  const rows = await knex('onboarding_templates')
    .where({ company_id: companyId, is_active: true })
    .orderBy('name', 'asc');
  return rows.map(serializeTemplate);
}

export async function getOnboardingTemplate(companyId, publicId) {
  const template = await knex('onboarding_templates')
    .where({ company_id: companyId, public_id: publicId })
    .first();
  if (!template) throw new NotFoundError('Onboarding template not found');
  const tasks = await knex('onboarding_tasks')
    .where({ company_id: companyId, template_id: template.id, is_active: true })
    .orderBy('task_order', 'asc');
  return { ...serializeTemplate(template), tasks: tasks.map(serializeTemplateTask) };
}

function serializeTemplate(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    description: row.description,
    is_active: !!row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function serializeTemplateTask(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    description: row.description,
    task_order: row.task_order,
    assigned_to_role_public_id: null,
    assigned_to_user_public_id: null,
    due_days_after_hire: row.due_days_after_hire,
    is_active: !!row.is_active,
  };
}

export async function createOnboardingTemplate(companyId, data) {
  const existing = await knex('onboarding_templates')
    .where({ company_id: companyId, code: data.code })
    .first();
  if (existing) throw new ConflictError('Template code already exists');
  const publicId = crypto.randomUUID();
  await knex('onboarding_templates').insert({
    public_id: publicId,
    company_id: companyId,
    name: data.name,
    code: data.code,
    description: data.description || null,
    is_active: true,
  });
  return getOnboardingTemplate(companyId, publicId);
}

export async function updateOnboardingTemplate(companyId, publicId, data) {
  const existing = await knex('onboarding_templates')
    .where({ company_id: companyId, public_id: publicId })
    .first();
  if (!existing) throw new NotFoundError('Onboarding template not found');
  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.description !== undefined) payload.description = data.description;
  if (data.is_active !== undefined) payload.is_active = data.is_active;
  if (Object.keys(payload).length > 0) {
    await knex('onboarding_templates')
      .where({ company_id: companyId, id: existing.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }
  return getOnboardingTemplate(companyId, publicId);
}

export async function deleteOnboardingTemplate(companyId, publicId) {
  const existing = await knex('onboarding_templates')
    .where({ company_id: companyId, public_id: publicId })
    .first();
  if (!existing) throw new NotFoundError('Onboarding template not found');
  await knex('onboarding_templates')
    .where({ company_id: companyId, id: existing.id })
    .update({ is_active: false, updated_at: knex.fn.now() });
  return { public_id: publicId, is_active: false };
}

export async function addOnboardingTask(companyId, templatePublicId, data) {
  const template = await knex('onboarding_templates')
    .where({ company_id: companyId, public_id: templatePublicId })
    .first();
  if (!template) throw new NotFoundError('Onboarding template not found');
  const publicId = crypto.randomUUID();
  await knex('onboarding_tasks').insert({
    public_id: publicId,
    company_id: companyId,
    template_id: template.id,
    name: data.name,
    description: data.description || null,
    task_order: data.task_order,
    assigned_to_role_id: null,
    assigned_to_user_id: null,
    due_days_after_hire: data.due_days_after_hire || null,
    is_active: true,
  });
  const row = await knex('onboarding_tasks').where({ company_id: companyId, public_id: publicId }).first();
  return serializeTemplateTask(row);
}

export async function updateOnboardingTask(companyId, templatePublicId, taskPublicId, data) {
  const template = await knex('onboarding_templates')
    .where({ company_id: companyId, public_id: templatePublicId })
    .first();
  if (!template) throw new NotFoundError('Onboarding template not found');
  const existing = await knex('onboarding_tasks')
    .where({ company_id: companyId, template_id: template.id, public_id: taskPublicId })
    .first();
  if (!existing) throw new NotFoundError('Onboarding task not found');
  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.description !== undefined) payload.description = data.description;
  if (data.task_order !== undefined) payload.task_order = data.task_order;
  if (data.due_days_after_hire !== undefined) payload.due_days_after_hire = data.due_days_after_hire;
  if (data.is_active !== undefined) payload.is_active = data.is_active;
  if (Object.keys(payload).length > 0) {
    await knex('onboarding_tasks')
      .where({ company_id: companyId, id: existing.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }
  const row = await knex('onboarding_tasks').where({ company_id: companyId, id: existing.id }).first();
  return serializeTemplateTask(row);
}

export async function deleteOnboardingTask(companyId, templatePublicId, taskPublicId) {
  const template = await knex('onboarding_templates')
    .where({ company_id: companyId, public_id: templatePublicId })
    .first();
  if (!template) throw new NotFoundError('Onboarding template not found');
  const existing = await knex('onboarding_tasks')
    .where({ company_id: companyId, template_id: template.id, public_id: taskPublicId })
    .first();
  if (!existing) throw new NotFoundError('Onboarding task not found');
  await knex('onboarding_tasks')
    .where({ company_id: companyId, id: existing.id })
    .update({ is_active: false, updated_at: knex.fn.now() });
  return { public_id: taskPublicId, is_active: false };
}

// ── Employee onboarding ──────────────────────────────────────────────────────

export async function startEmployeeOnboarding(companyId, employeePublicId, data) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const employmentRecord = await requireEmploymentRecord(companyId, employee.id, data.employment_record_public_id);
  const template = await knex('onboarding_templates')
    .where({ company_id: companyId, public_id: data.template_public_id, is_active: true })
    .first();
  if (!template) throw new NotFoundError('Onboarding template not found');

  const templateTasks = await knex('onboarding_tasks')
    .where({ company_id: companyId, template_id: template.id, is_active: true })
    .orderBy('task_order', 'asc');

  const startDate = data.start_date || toDateString(new Date());

  const publicId = await knex.transaction(async (trx) => {
    const onboardingPublicId = crypto.randomUUID();
    await trx('employee_onboarding').insert({
      public_id: onboardingPublicId,
      company_id: companyId,
      employee_id: employee.id,
      employment_record_id: employmentRecord.id,
      template_id: template.id,
      start_date: startDate,
      status: 'pending',
    });
    const onboarding = await trx('employee_onboarding')
      .where({ company_id: companyId, public_id: onboardingPublicId })
      .first();
    for (const task of templateTasks) {
      await trx('employee_onboarding_tasks').insert({
        public_id: crypto.randomUUID(),
        company_id: companyId,
        onboarding_id: onboarding.id,
        task_id: task.id,
        assigned_to_user_id: null,
        status: 'pending',
      });
    }
    return onboardingPublicId;
  });

  return getEmployeeOnboarding(companyId, employeePublicId, publicId);
}

export async function listEmployeeOnboardings(companyId, employeePublicId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const rows = await knex('employee_onboarding')
    .where({ company_id: companyId, employee_id: employee.id })
    .orderBy('created_at', 'desc');
  const result = [];
  for (const row of rows) {
    result.push(await serializeEmployeeOnboarding(companyId, row));
  }
  return result;
}

export async function getEmployeeOnboarding(companyId, employeePublicId, onboardingPublicId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const row = await knex('employee_onboarding')
    .where({ company_id: companyId, employee_id: employee.id, public_id: onboardingPublicId })
    .first();
  if (!row) throw new NotFoundError('Employee onboarding not found');
  return serializeEmployeeOnboarding(companyId, row);
}

async function serializeEmployeeOnboarding(companyId, row) {
  const template = await knex('onboarding_templates').where({ company_id: companyId, id: row.template_id }).first();
  const tasks = await knex('employee_onboarding_tasks as eot')
    .join('onboarding_tasks as t', function () {
      this.on('eot.task_id', 't.id').andOn('eot.company_id', 't.company_id');
    })
    .leftJoin('users as u', 'eot.completed_by_user_id', 'u.id')
    .where({ 'eot.company_id': companyId, 'eot.onboarding_id': row.id })
    .select('eot.*', 't.name as task_name', 't.description as task_description', 't.task_order as task_order', 't.due_days_after_hire as due_days_after_hire', 'u.public_id as completed_by_user_public_id')
    .orderBy('t.task_order', 'asc');
  return {
    public_id: row.public_id,
    template: template ? { public_id: template.public_id, name: template.name, code: template.code } : null,
    start_date: toDateString(row.start_date),
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    tasks: tasks.map((t) => ({
      public_id: t.public_id,
      task_name: t.task_name,
      task_description: t.task_description,
      task_order: t.task_order,
      status: t.status,
      completed_at: t.completed_at,
      completed_by_user_public_id: t.completed_by_user_public_id || null,
      notes: t.notes,
      due_days_after_hire: t.due_days_after_hire,
    })),
  };
}

export async function updateOnboardingTaskStatus(companyId, employeePublicId, onboardingPublicId, taskPublicId, data, actorUserId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const onboarding = await knex('employee_onboarding')
    .where({ company_id: companyId, employee_id: employee.id, public_id: onboardingPublicId })
    .first();
  if (!onboarding) throw new NotFoundError('Employee onboarding not found');
  const task = await knex('employee_onboarding_tasks')
    .where({ company_id: companyId, onboarding_id: onboarding.id, public_id: taskPublicId })
    .first();
  if (!task) throw new NotFoundError('Onboarding task not found');

  const status = data.status;
  if (!['completed', 'skipped', 'pending'].includes(status)) {
    throw new BadRequestError('Invalid task status');
  }

  const payload = { status, notes: data.notes !== undefined ? data.notes : task.notes };
  if (status === 'completed') {
    payload.completed_at = knex.fn.now();
    payload.completed_by_user_id = actorUserId ? await resolveActiveUserId(companyId, actorUserId) : null;
  } else {
    payload.completed_at = null;
    payload.completed_by_user_id = null;
  }

  await knex('employee_onboarding_tasks')
    .where({ company_id: companyId, id: task.id })
    .update({ ...payload, updated_at: knex.fn.now() });

  // Update onboarding status: if all tasks completed/skipped -> completed; if any pending -> in_progress.
  const tasks = await knex('employee_onboarding_tasks')
    .where({ company_id: companyId, onboarding_id: onboarding.id })
    .select('status');
  const allDone = tasks.length > 0 && tasks.every((t) => t.status === 'completed' || t.status === 'skipped');
  const anyStarted = tasks.some((t) => t.status === 'completed' || t.status === 'skipped');
  let onboardingStatus = onboarding.status;
  if (allDone) onboardingStatus = 'completed';
  else if (anyStarted) onboardingStatus = 'in_progress';
  if (onboardingStatus !== onboarding.status) {
    await knex('employee_onboarding')
      .where({ company_id: companyId, id: onboarding.id })
      .update({ status: onboardingStatus, updated_at: knex.fn.now() });
    if (onboardingStatus === 'completed') {
      await writeLifecycleEvent(companyId, {
        employee_id: employee.id,
        employment_record_id: onboarding.employment_record_id,
        event_type: 'onboarding',
        effective_date: toDateString(new Date()),
        actor_user_id: actorUserId,
        details: { onboarding_public_id: onboarding.public_id },
        notes: 'Onboarding completed',
      });
    }
  }

  return getEmployeeOnboarding(companyId, employeePublicId, onboardingPublicId);
}

async function resolveActiveUserId(companyId, userId) {
  const row = await knex('company_memberships')
    .where({ company_id: companyId, user_id: userId, is_active: true })
    .first('user_id');
  return row?.user_id || null;
}

// ── Probation reviews ─────────────────────────────────────────────────────────

export async function listProbationReviews(companyId, employeePublicId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const rows = await knex('probation_reviews as pr')
    .leftJoin('users as u', 'pr.reviewer_user_id', 'u.id')
    .leftJoin('employment_records as er', function () {
      this.on('pr.employment_record_id', 'er.id').andOn('pr.company_id', 'er.company_id');
    })
    .where({ 'pr.company_id': companyId, 'pr.employee_id': employee.id })
    .select('pr.*', 'u.public_id as reviewer_user_public_id', 'er.public_id as employment_record_public_id')
    .orderBy('pr.review_date', 'desc');
  const result = [];
  for (const row of rows) {
    result.push(await serializeProbationReview(companyId, row, employee.public_id));
  }
  return result;
}

export async function createProbationReview(companyId, employeePublicId, data, actorUserId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const employmentRecord = await requireEmploymentRecord(companyId, employee.id, data.employment_record_public_id);
  const reviewerUserId = await resolveActiveUserId(companyId, actorUserId);
  if (!reviewerUserId) throw new BadRequestError('Reviewer must be a company member');
  const publicId = crypto.randomUUID();
  await knex('probation_reviews').insert({
    public_id: publicId,
    company_id: companyId,
    employee_id: employee.id,
    employment_record_id: employmentRecord.id,
    review_date: data.review_date,
    reviewer_user_id: actorUserId,
    status: 'pending',
    comments: data.comments || null,
  });
  const row = await knex('probation_reviews as pr')
    .leftJoin('users as u', 'pr.reviewer_user_id', 'u.id')
    .leftJoin('employment_records as er', function () {
      this.on('pr.employment_record_id', 'er.id').andOn('pr.company_id', 'er.company_id');
    })
    .where({ 'pr.company_id': companyId, 'pr.public_id': publicId })
    .select('pr.*', 'u.public_id as reviewer_user_public_id', 'er.public_id as employment_record_public_id')
    .first();
  return serializeProbationReview(companyId, row, employee.public_id);
}

export async function updateProbationReview(companyId, reviewPublicId, data, actorUserId) {
  const existing = await knex('probation_reviews')
    .where({ company_id: companyId, public_id: reviewPublicId })
    .first();
  if (!existing) throw new NotFoundError('Probation review not found');

  const status = data.status;
  if (status && !['pending', 'passed', 'extended', 'failed'].includes(status)) {
    throw new BadRequestError('Invalid probation status');
  }

  const payload = {};
  if (status !== undefined) payload.status = status;
  if (data.comments !== undefined) payload.comments = data.comments;
  if (Object.keys(payload).length > 0) {
    await knex('probation_reviews')
      .where({ company_id: companyId, id: existing.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }

  if (status && status !== 'pending' && status !== existing.status) {
    const employee = await knex('employees').where({ company_id: companyId, id: existing.employee_id }).first();
    if (status === 'passed') {
      await knex('employment_records')
        .where({ company_id: companyId, id: existing.employment_record_id })
        .update({ confirmation_date: existing.review_date, updated_at: knex.fn.now() });
    }
    await writeLifecycleEvent(companyId, {
      employee_id: existing.employee_id,
      employment_record_id: existing.employment_record_id,
      event_type: status === 'passed' ? 'confirmation' : 'probation',
      effective_date: toDateString(existing.review_date),
      actor_user_id: actorUserId,
      details: { probation_review_public_id: existing.public_id, status },
      notes: data.comments || existing.comments,
    });
  }

  const row = await knex('probation_reviews as pr')
    .leftJoin('users as u', 'pr.reviewer_user_id', 'u.id')
    .leftJoin('employment_records as er', function () {
      this.on('pr.employment_record_id', 'er.id').andOn('pr.company_id', 'er.company_id');
    })
    .where({ 'pr.company_id': companyId, 'pr.id': existing.id })
    .select('pr.*', 'u.public_id as reviewer_user_public_id', 'er.public_id as employment_record_public_id')
    .first();
  const employee = await knex('employees').where({ company_id: companyId, id: existing.employee_id }).first();
  return serializeProbationReview(companyId, row, employee?.public_id);
}

async function serializeProbationReview(companyId, row, employeePublicId) {
  return {
    public_id: row.public_id,
    employee_public_id: employeePublicId || null,
    employment_record_public_id: row.employment_record_public_id || null,
    review_date: toDateString(row.review_date),
    reviewer_user_public_id: row.reviewer_user_public_id || null,
    status: row.status,
    comments: row.comments,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// ── Employment changes ───────────────────────────────────────────────────────

export async function listEmploymentChanges(companyId, employeePublicId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const rows = await knex('employment_changes')
    .where({ company_id: companyId, employee_id: employee.id })
    .orderBy('effective_date', 'desc');
  return rows.map(serializeEmploymentChange);
}

export async function createEmploymentChange(companyId, employeePublicId, data, actorUserId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const employmentRecord = await requireEmploymentRecord(companyId, employee.id, data.employment_record_public_id);
  const publicId = crypto.randomUUID();
  await knex('employment_changes').insert({
    public_id: publicId,
    company_id: companyId,
    employee_id: employee.id,
    employment_record_id: employmentRecord.id,
    change_type: data.change_type,
    effective_date: data.effective_date,
    details: data.details ? JSON.stringify(data.details) : null,
    reason: data.reason || null,
    approval_instance_id: null,
  });
  const row = await knex('employment_changes').where({ company_id: companyId, public_id: publicId }).first();
  return serializeEmploymentChange(row);
}

export async function linkEmploymentChangeApproval(companyId, changePublicId, approvalInstanceId) {
  await knex('employment_changes')
    .where({ company_id: companyId, public_id: changePublicId })
    .update({ approval_instance_id: approvalInstanceId, updated_at: knex.fn.now() });
}

export async function getEmploymentChange(companyId, changePublicId) {
  const row = await knex('employment_changes')
    .where({ company_id: companyId, public_id: changePublicId })
    .first();
  if (!row) throw new NotFoundError('Employment change not found');
  return serializeEmploymentChange(row);
}

function serializeEmploymentChange(row) {
  return {
    public_id: row.public_id,
    change_type: row.change_type,
    effective_date: toDateString(row.effective_date),
    details: parseJson(row.details),
    reason: row.reason,
    approval_instance_id: row.approval_instance_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// ── Exit records ─────────────────────────────────────────────────────────────

export async function listExitRecords(companyId, employeePublicId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const rows = await knex('employee_exit_records')
    .where({ company_id: companyId, employee_id: employee.id })
    .orderBy('exit_date', 'desc');
  return rows.map(serializeExitRecord);
}

export async function createExitRecord(companyId, employeePublicId, data) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const employmentRecord = await requireEmploymentRecord(companyId, employee.id, data.employment_record_public_id);
  const publicId = crypto.randomUUID();
  await knex('employee_exit_records').insert({
    public_id: publicId,
    company_id: companyId,
    employee_id: employee.id,
    employment_record_id: employmentRecord.id,
    exit_type: data.exit_type,
    exit_date: data.exit_date,
    reason: data.reason || null,
    is_eligible_for_rehire: data.is_eligible_for_rehire ?? false,
    clearance_status: 'pending',
    approval_instance_id: null,
  });
  const row = await knex('employee_exit_records').where({ company_id: companyId, public_id: publicId }).first();
  return serializeExitRecord(row);
}

export async function linkExitRecordApproval(companyId, exitPublicId, approvalInstanceId) {
  await knex('employee_exit_records')
    .where({ company_id: companyId, public_id: exitPublicId })
    .update({ approval_instance_id: approvalInstanceId, updated_at: knex.fn.now() });
}

export async function updateExitRecord(companyId, exitPublicId, data) {
  const existing = await knex('employee_exit_records')
    .where({ company_id: companyId, public_id: exitPublicId })
    .first();
  if (!existing) throw new NotFoundError('Exit record not found');
  const payload = {};
  if (data.clearance_status !== undefined) payload.clearance_status = data.clearance_status;
  if (data.is_eligible_for_rehire !== undefined) payload.is_eligible_for_rehire = data.is_eligible_for_rehire;
  if (data.reason !== undefined) payload.reason = data.reason;
  if (Object.keys(payload).length > 0) {
    await knex('employee_exit_records')
      .where({ company_id: companyId, id: existing.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }
  const row = await knex('employee_exit_records').where({ company_id: companyId, id: existing.id }).first();
  return serializeExitRecord(row);
}

export async function createExitInterview(companyId, exitPublicId, data, actorUserId) {
  const exitRecord = await knex('employee_exit_records')
    .where({ company_id: companyId, public_id: exitPublicId })
    .first();
  if (!exitRecord) throw new NotFoundError('Exit record not found');
  const interviewerUserId = await resolveActiveUserId(companyId, actorUserId);
  if (!interviewerUserId) throw new BadRequestError('Interviewer must be a company member');
  const publicId = crypto.randomUUID();
  await knex('exit_interviews').insert({
    public_id: publicId,
    company_id: companyId,
    exit_record_id: exitRecord.id,
    interview_date: data.interview_date,
    interviewer_user_id: actorUserId,
    feedback: data.feedback ? JSON.stringify(data.feedback) : null,
  });
  const row = await knex('exit_interviews').where({ company_id: companyId, public_id: publicId }).first();
  return serializeExitInterview(row);
}

export async function listExitInterviews(companyId, exitPublicId) {
  const exitRecord = await knex('employee_exit_records')
    .where({ company_id: companyId, public_id: exitPublicId })
    .first();
  if (!exitRecord) throw new NotFoundError('Exit record not found');
  const rows = await knex('exit_interviews')
    .where({ company_id: companyId, exit_record_id: exitRecord.id })
    .orderBy('interview_date', 'desc');
  return rows.map(serializeExitInterview);
}

function serializeExitRecord(row) {
  return {
    public_id: row.public_id,
    exit_type: row.exit_type,
    exit_date: toDateString(row.exit_date),
    reason: row.reason,
    is_eligible_for_rehire: !!row.is_eligible_for_rehire,
    clearance_status: row.clearance_status,
    approval_instance_id: row.approval_instance_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function serializeExitInterview(row) {
  return {
    public_id: row.public_id,
    interview_date: toDateString(row.interview_date),
    feedback: parseJson(row.feedback),
    created_at: row.created_at,
  };
}

export async function getEntityPublicIdForEmploymentChange(companyId, entityId) {
  const row = await knex('employment_changes').where({ company_id: companyId, id: entityId }).first('public_id');
  return row?.public_id ?? null;
}

export async function getEntityPublicIdForExitRecord(companyId, entityId) {
  const row = await knex('employee_exit_records').where({ company_id: companyId, id: entityId }).first('public_id');
  return row?.public_id ?? null;
}

export async function applyEmploymentChange(companyId, changeId, context, trx) {
  const change = await trx('employment_changes').where({ company_id: companyId, id: changeId }).first();
  if (!change) return;
  const details = parseJson(change.details) || {};

  // Optionally create a new primary assignment.
  if (details.branch_public_id || details.department_public_id || details.designation_public_id || details.grade_public_id) {
    const record = await trx('employment_records').where({ company_id: companyId, id: change.employment_record_id }).first();
    // close previous primary assignments on this record
    await trx('employee_assignments')
      .where({ company_id: companyId, employment_record_id: record.id, is_primary: true })
      .whereNull('effective_to')
      .update({ effective_to: trx.raw('DATE_SUB(?, INTERVAL 1 DAY)', [change.effective_date]), updated_at: trx.fn.now() });

    const branch = details.branch_public_id ? await trx('branches').where({ company_id: companyId, public_id: details.branch_public_id }).first() : null;
    const department = details.department_public_id ? await trx('departments').where({ company_id: companyId, public_id: details.department_public_id }).first() : null;
    const designation = details.designation_public_id ? await trx('designations').where({ company_id: companyId, public_id: details.designation_public_id }).first() : null;
    const grade = details.grade_public_id ? await trx('grades').where({ company_id: companyId, public_id: details.grade_public_id }).first() : null;

    await trx('employee_assignments').insert({
      public_id: crypto.randomUUID(),
      company_id: companyId,
      employee_id: change.employee_id,
      employment_record_id: record.id,
      branch_id: branch?.id || null,
      department_id: department?.id || null,
      designation_id: designation?.id || null,
      grade_id: grade?.id || null,
      reports_to_employee_id: null,
      is_primary: true,
      effective_from: change.effective_date,
      effective_to: null,
      assignment_status: 'active',
      change_reason: change.reason || change.change_type,
      is_active: true,
    });
  }

  if (details.employment_type_public_id) {
    const et = await trx('employment_types').where({ company_id: companyId, public_id: details.employment_type_public_id }).first();
    if (et) {
      await trx('employment_records')
        .where({ company_id: companyId, id: change.employment_record_id })
        .update({ employment_type_id: et.id, updated_at: trx.fn.now() });
    }
  }
  if (details.end_date) {
    await trx('employment_records')
      .where({ company_id: companyId, id: change.employment_record_id })
      .update({ end_date: details.end_date, updated_at: trx.fn.now() });
  }
  if (details.confirmation_date) {
    await trx('employment_records')
      .where({ company_id: companyId, id: change.employment_record_id })
      .update({ confirmation_date: details.confirmation_date, updated_at: trx.fn.now() });
  }

  await writeLifecycleEvent(companyId, {
    employee_id: change.employee_id,
    employment_record_id: change.employment_record_id,
    event_type: change.change_type,
    effective_date: toDateString(change.effective_date),
    actor_user_id: context.actorUserId,
    approval_instance_id: context.instance?.id || change.approval_instance_id,
    details,
    notes: change.reason,
  }, trx);
}

export async function applyExitRecord(companyId, exitId, context, trx) {
  const exitRecord = await trx('employee_exit_records').where({ company_id: companyId, id: exitId }).first();
  if (!exitRecord) return;
  await trx('employees')
    .where({ company_id: companyId, id: exitRecord.employee_id })
    .update({ is_active: false, updated_at: trx.fn.now() });
  await trx('employment_records')
    .where({ company_id: companyId, id: exitRecord.employment_record_id })
    .update({ end_date: exitRecord.exit_date, employment_status: 'terminated', updated_at: trx.fn.now() });
  await writeLifecycleEvent(companyId, {
    employee_id: exitRecord.employee_id,
    employment_record_id: exitRecord.employment_record_id,
    event_type: exitRecord.exit_type,
    effective_date: toDateString(exitRecord.exit_date),
    actor_user_id: context.actorUserId,
    approval_instance_id: context.instance?.id || exitRecord.approval_instance_id,
    details: { exit_record_public_id: exitRecord.public_id, is_eligible_for_rehire: !!exitRecord.is_eligible_for_rehire },
    notes: exitRecord.reason,
  }, trx);
}
