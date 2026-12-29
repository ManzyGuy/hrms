import express from 'express';
import { z } from 'zod';
import knex from '../../database/knex.js';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { writeAudit } from '../../utils/audit.js';
import { NotFoundError } from '../../utils/errors.js';
import PermissionModel from '../users/models/PermissionModel.js';
import * as approvalsService from '../approvals/approvals.service.js';
import * as service from './lifecycle.service.js';

// Load entity handlers.
import './lifecycle.effects.js';

const router = express.Router();

const canManage = [sessionAuth, requirePermission('lifecycle.manage')];
const canRead = [sessionAuth, requirePermission('lifecycle.manage')];

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD');

const templateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
  description: z.string().trim().max(2000).nullable().optional(),
});

const templateUpdateSchema = templateSchema.partial().omit({ code: true }).extend({
  code: z.string().trim().min(1).max(50).optional(),
  is_active: z.boolean().optional(),
});

const taskSchema = z.object({
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().max(2000).nullable().optional(),
  task_order: z.coerce.number().int().min(1),
  due_days_after_hire: z.coerce.number().int().min(0).nullable().optional(),
});

const taskUpdateSchema = taskSchema.partial().extend({ is_active: z.boolean().optional() });

const startOnboardingSchema = z.object({
  template_public_id: z.string().uuid(),
  employment_record_public_id: z.string().uuid(),
  start_date: dateString.optional(),
});

const updateTaskStatusSchema = z.object({
  status: z.enum(['pending', 'completed', 'skipped']),
  notes: z.string().trim().max(2000).nullable().optional(),
});

const probationCreateSchema = z.object({
  employment_record_public_id: z.string().uuid(),
  review_date: dateString,
  comments: z.string().trim().max(5000).nullable().optional(),
});

const probationUpdateSchema = z.object({
  status: z.enum(['pending', 'passed', 'extended', 'failed']).optional(),
  comments: z.string().trim().max(5000).nullable().optional(),
});

const employmentChangeSchema = z.object({
  employment_record_public_id: z.string().uuid(),
  change_type: z.enum(['promotion', 'transfer', 'contract_renewal', 'salary_change', 'confirmation']),
  effective_date: dateString,
  details: z.record(z.any()).nullable().optional(),
  reason: z.string().trim().max(2000).nullable().optional(),
});

const exitSchema = z.object({
  employment_record_public_id: z.string().uuid(),
  exit_type: z.enum(['resignation', 'termination', 'retirement', 'contract_end']),
  exit_date: dateString,
  reason: z.string().trim().max(2000).nullable().optional(),
  is_eligible_for_rehire: z.boolean().optional(),
});

const exitUpdateSchema = z.object({
  clearance_status: z.enum(['pending', 'in_progress', 'completed']).optional(),
  is_eligible_for_rehire: z.boolean().optional(),
  reason: z.string().trim().max(2000).nullable().optional(),
});

const exitInterviewSchema = z.object({
  interview_date: dateString,
  feedback: z.record(z.any()).nullable().optional(),
});

const confirmSchema = z.object({
  employment_record_public_id: z.string().uuid(),
  confirmation_date: dateString,
});

// ── Onboarding templates ─────────────────────────────────────────────────────

router.get('/onboarding/templates', canManage, async (req, res) => {
  const data = await service.listOnboardingTemplates(req.auth.session.company_id);
  return sendSuccess(res, { message: 'Onboarding templates retrieved', data });
});

router.post('/onboarding/templates', canManage, async (req, res) => {
  const input = templateSchema.parse(req.body);
  const data = await service.createOnboardingTemplate(req.auth.session.company_id, input);
  await writeAudit(req, { action: 'onboarding.template.created', entityType: 'onboarding_template', entityPublicId: data.public_id });
  return sendSuccess(res, { statusCode: 201, message: 'Onboarding template created', data });
});

router.get('/onboarding/templates/:publicId', canManage, async (req, res) => {
  const data = await service.getOnboardingTemplate(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Onboarding template retrieved', data });
});

router.patch('/onboarding/templates/:publicId', canManage, async (req, res) => {
  const input = templateUpdateSchema.parse(req.body);
  const data = await service.updateOnboardingTemplate(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, { action: 'onboarding.template.updated', entityType: 'onboarding_template', entityPublicId: data.public_id });
  return sendSuccess(res, { message: 'Onboarding template updated', data });
});

router.delete('/onboarding/templates/:publicId', canManage, async (req, res) => {
  const data = await service.deleteOnboardingTemplate(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, { action: 'onboarding.template.deactivated', entityType: 'onboarding_template', entityPublicId: data.public_id });
  return sendSuccess(res, { message: 'Onboarding template deactivated', data });
});

router.post('/onboarding/templates/:publicId/tasks', canManage, async (req, res) => {
  const input = taskSchema.parse(req.body);
  const data = await service.addOnboardingTask(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, { action: 'onboarding.task.created', entityType: 'onboarding_template', entityPublicId: req.params.publicId });
  return sendSuccess(res, { statusCode: 201, message: 'Onboarding task created', data });
});

router.patch('/onboarding/templates/:publicId/tasks/:taskPublicId', canManage, async (req, res) => {
  const input = taskUpdateSchema.parse(req.body);
  const data = await service.updateOnboardingTask(req.auth.session.company_id, req.params.publicId, req.params.taskPublicId, input);
  return sendSuccess(res, { message: 'Onboarding task updated', data });
});

router.delete('/onboarding/templates/:publicId/tasks/:taskPublicId', canManage, async (req, res) => {
  const data = await service.deleteOnboardingTask(req.auth.session.company_id, req.params.publicId, req.params.taskPublicId);
  return sendSuccess(res, { message: 'Onboarding task deactivated', data });
});

// ── Employee onboarding ──────────────────────────────────────────────────────

router.get('/employees/:publicId/onboarding', canManage, async (req, res) => {
  const data = await service.listEmployeeOnboardings(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Employee onboarding retrieved', data });
});

router.post('/employees/:publicId/onboarding', canManage, async (req, res) => {
  const input = startOnboardingSchema.parse(req.body);
  const data = await service.startEmployeeOnboarding(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, { action: 'employee.onboarding.started', entityType: 'employee', entityPublicId: req.params.publicId });
  return sendSuccess(res, { statusCode: 201, message: 'Employee onboarding started', data });
});

router.get('/employees/:publicId/onboarding/:onboardingPublicId', canManage, async (req, res) => {
  const data = await service.getEmployeeOnboarding(req.auth.session.company_id, req.params.publicId, req.params.onboardingPublicId);
  return sendSuccess(res, { message: 'Employee onboarding retrieved', data });
});

router.patch('/employees/:publicId/onboarding/:onboardingPublicId/tasks/:taskPublicId', canManage, async (req, res) => {
  const input = updateTaskStatusSchema.parse(req.body);
  const data = await service.updateOnboardingTaskStatus(
    req.auth.session.company_id,
    req.params.publicId,
    req.params.onboardingPublicId,
    req.params.taskPublicId,
    input,
    req.auth.user.id,
  );
  await writeAudit(req, { action: 'employee.onboarding.task.updated', entityType: 'employee', entityPublicId: req.params.publicId });
  return sendSuccess(res, { message: 'Onboarding task updated', data });
});

// ── Lifecycle events ─────────────────────────────────────────────────────────

router.get('/employees/:publicId/lifecycle-events', canManage, async (req, res) => {
  const data = await service.listLifecycleEvents(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Lifecycle events retrieved', data });
});

// ── Probation reviews ─────────────────────────────────────────────────────────

router.get('/employees/:publicId/probation-reviews', canManage, async (req, res) => {
  const data = await service.listProbationReviews(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Probation reviews retrieved', data });
});

router.post('/employees/:publicId/probation-reviews', canManage, async (req, res) => {
  const input = probationCreateSchema.parse(req.body);
  const data = await service.createProbationReview(req.auth.session.company_id, req.params.publicId, input, req.auth.user.id);
  await writeAudit(req, { action: 'employee.probation_review.created', entityType: 'employee', entityPublicId: req.params.publicId });
  return sendSuccess(res, { statusCode: 201, message: 'Probation review created', data });
});

router.patch('/probation-reviews/:publicId', canManage, async (req, res) => {
  const input = probationUpdateSchema.parse(req.body);
  const data = await service.updateProbationReview(req.auth.session.company_id, req.params.publicId, input, req.auth.user.id);
  await writeAudit(req, { action: 'employee.probation_review.updated', entityType: 'probation_review', entityPublicId: data.public_id });
  return sendSuccess(res, { message: 'Probation review updated', data });
});

// ── Confirmation ──────────────────────────────────────────────────────────────

router.post('/employees/:publicId/confirm', canManage, async (req, res) => {
  const input = confirmSchema.parse(req.body);
  const companyId = req.auth.session.company_id;
  const employee = await knex('employees').where({ company_id: companyId, public_id: req.params.publicId }).first();
  if (!employee) throw new NotFoundError('Employee not found');
  const record = await knex('employment_records')
    .where({ company_id: companyId, employee_id: employee.id, public_id: input.employment_record_public_id })
    .first();
  if (!record) throw new NotFoundError('Employment record not found');
  await knex('employment_records')
    .where({ company_id: companyId, id: record.id })
    .update({ confirmation_date: input.confirmation_date, updated_at: knex.fn.now() });
  await service.writeLifecycleEvent(companyId, {
    employee_id: employee.id,
    employment_record_id: record.id,
    event_type: 'confirmation',
    effective_date: input.confirmation_date,
    actor_user_id: req.auth.user.id,
    details: { confirmation_date: input.confirmation_date },
    notes: 'Employee confirmed',
  });
  await writeAudit(req, { action: 'employee.confirmed', entityType: 'employee', entityPublicId: req.params.publicId });
  return sendSuccess(res, { message: 'Employee confirmed', data: { public_id: req.params.publicId, confirmation_date: input.confirmation_date } });
});

// ── Employment changes ───────────────────────────────────────────────────────

router.get('/employees/:publicId/employment-changes', canManage, async (req, res) => {
  const data = await service.listEmploymentChanges(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Employment changes retrieved', data });
});

router.post('/employees/:publicId/employment-changes', canManage, async (req, res) => {
  const input = employmentChangeSchema.parse(req.body);
  const companyId = req.auth.session.company_id;
  const change = await service.createEmploymentChange(companyId, req.params.publicId, input, req.auth.user.id);

  // Start approval instance if a workflow exists.
  let approval = null;
  try {
    const workflow = await approvalsService.startInstance(
      companyId,
      { entityType: 'employment_change', workflowCode: 'EMPLOYMENT_CHANGE', entityId: await resolveEmploymentChangeId(companyId, change.public_id), requestedByUserId: req.auth.user.id, comments: input.reason },
      knex,
    );
    approval = workflow.instance;
    await service.linkEmploymentChangeApproval(companyId, change.public_id, approval.id);
  } catch (err) {
    // If no workflow configured, leave change without approval.
  }

  await writeAudit(req, { action: 'employee.employment_change.created', entityType: 'employee', entityPublicId: req.params.publicId });
  return sendSuccess(res, { statusCode: 201, message: 'Employment change created', data: { ...change, approval_instance_public_id: approval?.public_id || null } });
});

router.get('/employment-changes/:publicId', canManage, async (req, res) => {
  const data = await service.getEmploymentChange(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Employment change retrieved', data });
});

async function resolveEmploymentChangeId(companyId, publicId) {
  const row = await knex('employment_changes').where({ company_id: companyId, public_id: publicId }).first('id');
  return row.id;
}

// ── Exit records ──────────────────────────────────────────────────────────────

router.get('/employees/:publicId/exit-records', canManage, async (req, res) => {
  const data = await service.listExitRecords(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Exit records retrieved', data });
});

router.post('/employees/:publicId/exit', canManage, async (req, res) => {
  const input = exitSchema.parse(req.body);
  const companyId = req.auth.session.company_id;
  const exitRecord = await service.createExitRecord(companyId, req.params.publicId, input);

  let approval = null;
  try {
    const exitId = await resolveExitRecordId(companyId, exitRecord.public_id);
    const workflow = await approvalsService.startInstance(
      companyId,
      { entityType: 'employee_exit', workflowCode: 'EMPLOYEE_EXIT', entityId: exitId, requestedByUserId: req.auth.user.id, comments: input.reason },
      knex,
    );
    approval = workflow.instance;
    await service.linkExitRecordApproval(companyId, exitRecord.public_id, approval.id);
  } catch (err) {
    // no workflow configured
  }

  await writeAudit(req, { action: 'employee.exit.created', entityType: 'employee', entityPublicId: req.params.publicId });
  return sendSuccess(res, { statusCode: 201, message: 'Exit record created', data: { ...exitRecord, approval_instance_public_id: approval?.public_id || null } });
});

router.patch('/exit-records/:publicId', canManage, async (req, res) => {
  const input = exitUpdateSchema.parse(req.body);
  const data = await service.updateExitRecord(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, { action: 'employee.exit.updated', entityType: 'exit_record', entityPublicId: data.public_id });
  return sendSuccess(res, { message: 'Exit record updated', data });
});

router.post('/exit-records/:publicId/interviews', canManage, async (req, res) => {
  const input = exitInterviewSchema.parse(req.body);
  const data = await service.createExitInterview(req.auth.session.company_id, req.params.publicId, input, req.auth.user.id);
  await writeAudit(req, { action: 'employee.exit_interview.created', entityType: 'exit_record', entityPublicId: req.params.publicId });
  return sendSuccess(res, { statusCode: 201, message: 'Exit interview created', data });
});

router.get('/exit-records/:publicId/interviews', canManage, async (req, res) => {
  const data = await service.listExitInterviews(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Exit interviews retrieved', data });
});

async function resolveExitRecordId(companyId, publicId) {
  const row = await knex('employee_exit_records').where({ company_id: companyId, public_id: publicId }).first('id');
  return row.id;
}

export default router;
