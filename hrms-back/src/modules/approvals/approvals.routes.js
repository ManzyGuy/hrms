import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission, requireAnyPermission } from '../../middleware/requirePermission.js';
import PermissionModel from '../users/models/PermissionModel.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { writeAudit } from '../../utils/audit.js';
import { ForbiddenError } from '../../utils/errors.js';
import * as service from './approvals.service.js';
import * as correctionsService from './profileCorrections.service.js';

const router = express.Router();

const canReadApprovals = [sessionAuth, requirePermission('approvals.read')];
const canManageApprovals = [sessionAuth, requirePermission('approvals.manage')];
const canReadCorrections = [
  sessionAuth,
  requireAnyPermission(['employees.read', 'approvals.read', 'employees.read_self']),
];
const canCreateCorrection = [
  sessionAuth,
  requireAnyPermission(['employees.read_self', 'employees.update']),
];

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date');

const stepSchema = z.object({
  step_name: z.string().trim().min(1).max(100),
  approver_type: z.enum(['role', 'line_manager', 'named_user']),
  approver_role_public_id: z.string().uuid().nullable().optional(),
  approver_user_public_id: z.string().uuid().nullable().optional(),
  fallback_role_public_id: z.string().uuid().nullable().optional(),
  timeout_hours: z.coerce.number().int().min(1).max(8760).nullable().optional(),
  escalation_role_public_id: z.string().uuid().nullable().optional(),
});

const workflowCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
  entity_type: z.string().trim().min(1).max(50),
  description: z.string().max(2000).nullable().optional(),
  steps: z.array(stepSchema).min(1).max(20),
});

const workflowUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(2000).nullable().optional(),
  is_active: z.boolean().optional(),
});

const workflowVersionSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(2000).nullable().optional(),
  steps: z.array(stepSchema).min(1).max(20).optional(),
});

const actionSchema = z.object({
  action: z.enum(['approve', 'reject', 'return', 'cancel']),
  comments: z.string().max(2000).nullable().optional(),
});

const delegationSchema = z.object({
  delegator_user_public_id: z.string().uuid().optional(),
  delegate_user_public_id: z.string().uuid(),
  workflow_public_id: z.string().uuid().nullable().optional(),
  start_date: dateString,
  end_date: dateString,
});

const correctionCreateSchema = z.object({
  employee_public_id: z.string().uuid().optional(),
  field_name: z.string().trim().min(1).max(100),
  proposed_value: z.string().max(2000),
  reason: z.string().trim().min(1).max(2000),
});

const correctionResubmitSchema = z.object({
  proposed_value: z.string().max(2000).optional(),
  reason: z.string().trim().min(1).max(2000).optional(),
});

async function hasPermission(req, code) {
  return PermissionModel.userHasPermission(req.auth.user.id, req.auth.session.company_id, code);
}

// ── Approval workflows ───────────────────────────────────────────────────────

router.get('/approval-workflows', canReadApprovals, async (req, res) => {
  const query = z.object({ entity_type: z.string().trim().max(50).optional() }).parse(req.query);
  const data = await service.listWorkflows(req.auth.session.company_id, query);
  return sendSuccess(res, { message: 'Approval workflows retrieved successfully', data });
});

router.post('/approval-workflows', canManageApprovals, async (req, res) => {
  const input = workflowCreateSchema.parse(req.body);
  const data = await service.createWorkflow(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'approval_workflow.created',
    entityType: 'approval_workflow',
    entityPublicId: data.public_id,
    details: { code: data.code, version: data.version, steps: data.steps.length },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Approval workflow created successfully', data });
});

router.get('/approval-workflows/:publicId', canReadApprovals, async (req, res) => {
  const data = await service.getWorkflow(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Approval workflow retrieved successfully', data });
});

router.patch('/approval-workflows/:publicId', canManageApprovals, async (req, res) => {
  const input = workflowUpdateSchema.parse(req.body);
  const data = await service.updateWorkflow(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'approval_workflow.updated',
    entityType: 'approval_workflow',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Approval workflow updated successfully', data });
});

router.post('/approval-workflows/:publicId/versions', canManageApprovals, async (req, res) => {
  const input = workflowVersionSchema.parse(req.body ?? {});
  const data = await service.createWorkflowVersion(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'approval_workflow.version_created',
    entityType: 'approval_workflow',
    entityPublicId: data.public_id,
    details: { code: data.code, version: data.version },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Approval workflow version created successfully', data });
});

// ── Approval instances ───────────────────────────────────────────────────────

router.get('/approvals/pending', canReadApprovals, async (req, res) => {
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listPendingForActor(
    req.auth.session.company_id,
    req.auth.user.id,
    { page, pageSize },
  );
  return sendSuccess(res, {
    message: 'Pending approvals retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/approvals', canReadApprovals, async (req, res) => {
  const query = z
    .object({
      status: z.enum(['pending', 'returned', 'approved', 'rejected', 'cancelled']).optional(),
      entity_type: z.string().trim().max(50).optional(),
      mine: z.enum(['true', 'false']).optional(),
    })
    .parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listInstances(req.auth.session.company_id, {
    page,
    pageSize,
    status: query.status,
    entity_type: query.entity_type,
    requestedByUserId: query.mine === 'true' ? req.auth.user.id : undefined,
  });
  return sendSuccess(res, {
    message: 'Approvals retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/approvals/:publicId', canReadApprovals, async (req, res) => {
  const data = await service.getInstanceDetail(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Approval retrieved successfully', data });
});

router.post('/approvals/:publicId/actions', sessionAuth, async (req, res) => {
  const input = actionSchema.parse(req.body);
  if (input.action !== 'cancel') {
    const allowed = await hasPermission(req, 'approvals.act');
    if (!allowed) throw new ForbiddenError();
  }
  const data = await service.actOnInstance(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
    {
      ...input,
      canManage: await hasPermission(req, 'approvals.manage'),
    },
  );
  await writeAudit(req, {
    action: `approval.${input.action}`,
    entityType: 'approval_instance',
    entityPublicId: data.public_id,
    details: { action: input.action, entity_type: data.entity_type, entity_public_id: data.entity_public_id },
  });
  return sendSuccess(res, { message: `Approval ${input.action} recorded successfully`, data });
});

// ── Delegations ──────────────────────────────────────────────────────────────

router.get('/approval-delegations', sessionAuth, async (req, res) => {
  const { page, pageSize } = parsePagination(req.query);
  const canReadAll = await hasPermission(req, 'approvals.manage');
  const result = await service.listDelegations(req.auth.session.company_id, {
    page,
    pageSize,
    userId: canReadAll ? undefined : req.auth.user.id,
  });
  return sendSuccess(res, {
    message: 'Approval delegations retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.post('/approval-delegations', sessionAuth, async (req, res) => {
  const input = delegationSchema.parse(req.body);
  const data = await service.createDelegation(
    req.auth.session.company_id,
    req.auth.user,
    input,
    { canManage: await hasPermission(req, 'approvals.manage') },
  );
  await writeAudit(req, {
    action: 'approval_delegation.created',
    entityType: 'approval_delegation',
    entityPublicId: data.public_id,
    details: { delegate_user_public_id: input.delegate_user_public_id },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Approval delegation created successfully', data });
});

router.delete('/approval-delegations/:publicId', sessionAuth, async (req, res) => {
  const data = await service.deactivateDelegation(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
  );
  await writeAudit(req, {
    action: 'approval_delegation.removed',
    entityType: 'approval_delegation',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Approval delegation removed successfully', data });
});

// ── Profile correction requests ──────────────────────────────────────────────

router.get('/profile-corrections', canReadCorrections, async (req, res) => {
  const query = z
    .object({
      status: z.enum(['pending', 'returned', 'approved', 'rejected', 'cancelled']).optional(),
      mine: z.enum(['true', 'false']).optional(),
    })
    .parse(req.query);
  const { page, pageSize } = parsePagination(req.query);

  const canReadAll = (await hasPermission(req, 'employees.read')) || (await hasPermission(req, 'approvals.read'));
  const requestedByUserId =
    !canReadAll || query.mine === 'true' ? req.auth.user.id : undefined;

  const result = await correctionsService.listProfileCorrections(req.auth.session.company_id, {
    page,
    pageSize,
    status: query.status,
    requestedByUserId,
  });
  return sendSuccess(res, {
    message: 'Profile correction requests retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.post('/profile-corrections', canCreateCorrection, async (req, res) => {
  const input = correctionCreateSchema.parse(req.body);
  const canManage = await hasPermission(req, 'employees.update');
  const data = await correctionsService.createProfileCorrection(
    req.auth.session.company_id,
    req.auth.user,
    input,
    { canManage },
  );
  await writeAudit(req, {
    action: 'profile_correction.submitted',
    entityType: 'profile_correction_request',
    entityPublicId: data.public_id,
    details: { employee_public_id: data.employee.public_id, field_name: data.field_name },
  });
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Profile correction request submitted successfully',
    data,
  });
});

router.get('/profile-corrections/:publicId', canReadCorrections, async (req, res) => {
  const canReadAll = (await hasPermission(req, 'employees.read')) || (await hasPermission(req, 'approvals.read'));
  const data = await correctionsService.getProfileCorrection(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
    { canReadAll },
  );
  return sendSuccess(res, { message: 'Profile correction request retrieved successfully', data });
});

router.post('/profile-corrections/:publicId/resubmit', sessionAuth, async (req, res) => {
  const input = correctionResubmitSchema.parse(req.body ?? {});
  const data = await correctionsService.resubmitProfileCorrection(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
    input,
  );
  await writeAudit(req, {
    action: 'profile_correction.resubmitted',
    entityType: 'profile_correction_request',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Profile correction request resubmitted successfully', data });
});

export default router;
