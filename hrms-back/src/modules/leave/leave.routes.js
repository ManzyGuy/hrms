import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission, requireAnyPermission } from '../../middleware/requirePermission.js';
import PermissionModel from '../users/models/PermissionModel.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { writeAudit } from '../../utils/audit.js';
import * as service from './leave.service.js';
import * as applicationsService from './leaveApplications.service.js';
import './leave.effects.js';

const router = express.Router();

const canRead = [sessionAuth, requireAnyPermission(['leave.read', 'leave.manage'])];
const canManage = [sessionAuth, requirePermission('leave.manage')];
const canApply = [sessionAuth, requireAnyPermission(['leave.apply', 'leave.manage'])];

async function hasPermission(req, code) {
  return PermissionModel.userHasPermission(req.auth.user.id, req.auth.session.company_id, code);
}

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date');
const optionalDate = dateString.nullable().optional();

// ── Schemas ──────────────────────────────────────────────────────────────────

const leaveTypeCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
  is_paid: z.boolean().optional(),
  allows_negative_balance: z.boolean().optional(),
  requires_supporting_document: z.boolean().optional(),
});
const leaveTypeUpdateSchema = leaveTypeCreateSchema.omit({ code: true }).partial().extend({
  is_active: z.boolean().optional(),
});

const entitlementSchema = z.object({
  leave_type_public_id: z.string().uuid(),
  entitlement_days: z.coerce.number().min(0).max(366),
  accrual_type: z.enum(['upfront', 'monthly', 'none']).optional(),
  accrual_rate: z.coerce.number().min(0).max(31).nullable().optional(),
  max_carry_forward_days: z.coerce.number().min(0).max(366).optional(),
  carry_forward_expiry_months: z.coerce.number().int().min(1).max(120).nullable().optional(),
});

const policyCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
  description: z.string().max(2000).nullable().optional(),
  entitlements: z.array(entitlementSchema).max(100).optional(),
});
const policyUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(2000).nullable().optional(),
  is_active: z.boolean().optional(),
  entitlements: z.array(entitlementSchema).max(100).optional(),
});

const holidayCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  holiday_date: dateString,
  is_recurring: z.boolean().optional(),
  description: z.string().max(2000).nullable().optional(),
});
const holidayUpdateSchema = holidayCreateSchema.partial().extend({
  is_active: z.boolean().optional(),
});

const blackoutCreateSchema = z.object({
  leave_type_public_id: z.string().uuid().nullable().optional(),
  start_date: dateString,
  end_date: dateString,
  reason: z.string().trim().min(1).max(255),
});
const blackoutUpdateSchema = blackoutCreateSchema.partial().extend({
  is_active: z.boolean().optional(),
});

const allocationCreateSchema = z.object({
  employee_public_id: z.string().uuid(),
  leave_type_public_id: z.string().uuid(),
  leave_policy_public_id: z.string().uuid().optional(),
  entitlement_days: z.coerce.number().min(0).max(366).optional(),
  cycle_start_date: dateString,
  cycle_end_date: dateString,
});

const applyPolicySchema = z.object({
  employee_public_id: z.string().uuid(),
  policy_public_id: z.string().uuid(),
  cycle_start_date: dateString,
  cycle_end_date: dateString,
});

const adjustmentSchema = z.object({
  days: z.coerce.number().min(-366).max(366).refine((value) => value !== 0, 'Days cannot be zero'),
  reason: z.string().trim().min(1).max(500),
  transaction_date: dateString.optional(),
});

const applicationCreateSchema = z.object({
  employee_public_id: z.string().uuid().optional(),
  leave_type_public_id: z.string().uuid(),
  start_date: dateString,
  end_date: dateString,
  start_day_type: z.enum(['full', 'first_half', 'second_half']).optional(),
  end_day_type: z.enum(['full', 'first_half', 'second_half']).optional(),
  reason: z.string().max(2000).nullable().optional(),
  covering_employee_public_id: z.string().uuid().nullable().optional(),
  supporting_document_public_id: z.string().uuid().nullable().optional(),
});

const applicationListQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'returned', 'cancelled']).optional(),
  employee_public_id: z.string().uuid().optional(),
  leave_type_public_id: z.string().uuid().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

const applicationResubmitSchema = z.object({
  start_date: dateString.optional(),
  end_date: dateString.optional(),
  start_day_type: z.enum(['full', 'first_half', 'second_half']).optional(),
  end_day_type: z.enum(['full', 'first_half', 'second_half']).optional(),
  reason: z.string().max(2000).nullable().optional(),
});

const applicationCancelSchema = z.object({
  comments: z.string().max(2000).nullable().optional(),
});

// ── Leave types ──────────────────────────────────────────────────────────────

router.get('/leave/types', canRead, async (req, res) => {
  const { include_inactive: includeInactive } = z
    .object({ include_inactive: z.enum(['true', 'false']).optional() })
    .parse(req.query);
  const data = await service.listLeaveTypes(req.auth.session.company_id, {
    includeInactive: includeInactive === 'true',
  });
  return sendSuccess(res, { message: 'Leave types retrieved successfully', data });
});

router.post('/leave/types', canManage, async (req, res) => {
  const input = leaveTypeCreateSchema.parse(req.body);
  const data = await service.createLeaveType(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'leave_type.created',
    entityType: 'leave_type',
    entityPublicId: data.public_id,
    details: { code: data.code, name: data.name },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Leave type created successfully', data });
});

router.patch('/leave/types/:publicId', canManage, async (req, res) => {
  const input = leaveTypeUpdateSchema.parse(req.body);
  const data = await service.updateLeaveType(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'leave_type.updated',
    entityType: 'leave_type',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Leave type updated successfully', data });
});

router.delete('/leave/types/:publicId', canManage, async (req, res) => {
  const data = await service.deactivateLeaveType(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'leave_type.deactivated',
    entityType: 'leave_type',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Leave type deactivated successfully', data });
});

// ── Leave policies ───────────────────────────────────────────────────────────

router.get('/leave/policies', canRead, async (req, res) => {
  const { include_inactive: includeInactive } = z
    .object({ include_inactive: z.enum(['true', 'false']).optional() })
    .parse(req.query);
  const data = await service.listPolicies(req.auth.session.company_id, {
    includeInactive: includeInactive === 'true',
  });
  return sendSuccess(res, { message: 'Leave policies retrieved successfully', data });
});

router.post('/leave/policies', canManage, async (req, res) => {
  const input = policyCreateSchema.parse(req.body);
  const data = await service.createPolicy(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'leave_policy.created',
    entityType: 'leave_policy',
    entityPublicId: data.public_id,
    details: { code: data.code, name: data.name },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Leave policy created successfully', data });
});

router.get('/leave/policies/:publicId', canRead, async (req, res) => {
  const data = await service.getPolicy(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Leave policy retrieved successfully', data });
});

router.patch('/leave/policies/:publicId', canManage, async (req, res) => {
  const input = policyUpdateSchema.parse(req.body);
  const data = await service.updatePolicy(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'leave_policy.updated',
    entityType: 'leave_policy',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Leave policy updated successfully', data });
});

router.delete('/leave/policies/:publicId', canManage, async (req, res) => {
  const data = await service.deactivatePolicy(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'leave_policy.deactivated',
    entityType: 'leave_policy',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Leave policy deactivated successfully', data });
});

// ── Public holidays ──────────────────────────────────────────────────────────

router.get('/leave/holidays', canRead, async (req, res) => {
  const { include_inactive: includeInactive } = z
    .object({ include_inactive: z.enum(['true', 'false']).optional() })
    .parse(req.query);
  const data = await service.listPublicHolidays(req.auth.session.company_id, {
    includeInactive: includeInactive === 'true',
  });
  return sendSuccess(res, { message: 'Public holidays retrieved successfully', data });
});

router.post('/leave/holidays', canManage, async (req, res) => {
  const input = holidayCreateSchema.parse(req.body);
  const data = await service.createPublicHoliday(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'public_holiday.created',
    entityType: 'public_holiday',
    entityPublicId: data.public_id,
    details: { holiday_date: data.holiday_date },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Public holiday created successfully', data });
});

router.patch('/leave/holidays/:publicId', canManage, async (req, res) => {
  const input = holidayUpdateSchema.parse(req.body);
  const data = await service.updatePublicHoliday(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'public_holiday.updated',
    entityType: 'public_holiday',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Public holiday updated successfully', data });
});

router.delete('/leave/holidays/:publicId', canManage, async (req, res) => {
  const data = await service.deactivatePublicHoliday(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'public_holiday.deactivated',
    entityType: 'public_holiday',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Public holiday deactivated successfully', data });
});

// ── Blackout periods ─────────────────────────────────────────────────────────

router.get('/leave/blackout-periods', canRead, async (req, res) => {
  const { include_inactive: includeInactive } = z
    .object({ include_inactive: z.enum(['true', 'false']).optional() })
    .parse(req.query);
  const data = await service.listBlackoutPeriods(req.auth.session.company_id, {
    includeInactive: includeInactive === 'true',
  });
  return sendSuccess(res, { message: 'Blackout periods retrieved successfully', data });
});

router.post('/leave/blackout-periods', canManage, async (req, res) => {
  const input = blackoutCreateSchema.parse(req.body);
  const data = await service.createBlackoutPeriod(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'leave_blackout.created',
    entityType: 'leave_blackout',
    entityPublicId: data.public_id,
    details: { start_date: data.start_date, end_date: data.end_date },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Blackout period created successfully', data });
});

router.patch('/leave/blackout-periods/:publicId', canManage, async (req, res) => {
  const input = blackoutUpdateSchema.parse(req.body);
  const data = await service.updateBlackoutPeriod(
    req.auth.session.company_id,
    req.params.publicId,
    input,
  );
  await writeAudit(req, {
    action: 'leave_blackout.updated',
    entityType: 'leave_blackout',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Blackout period updated successfully', data });
});

router.delete('/leave/blackout-periods/:publicId', canManage, async (req, res) => {
  const data = await service.deactivateBlackoutPeriod(
    req.auth.session.company_id,
    req.params.publicId,
  );
  await writeAudit(req, {
    action: 'leave_blackout.deactivated',
    entityType: 'leave_blackout',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Blackout period deactivated successfully', data });
});

// ── Allocations, ledger and balances ─────────────────────────────────────────

router.get('/leave/allocations', canRead, async (req, res) => {
  const query = z
    .object({
      employee_public_id: z.string().uuid().optional(),
      leave_type_public_id: z.string().uuid().optional(),
      include_inactive: z.enum(['true', 'false']).optional(),
    })
    .parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const canManageAll = await hasPermission(req, 'leave.manage');

  let employeeId;
  if (!canManageAll) {
    const own = await applicationsService.resolveOwnEmployee(
      req.auth.session.company_id,
      req.auth.user.id,
    );
    employeeId = own.id;
  }

  const result = await service.listAllocations(req.auth.session.company_id, {
    page,
    pageSize,
    employeeId,
    employeePublicId: canManageAll ? query.employee_public_id : undefined,
    leaveTypePublicId: query.leave_type_public_id,
    includeInactive: query.include_inactive === 'true',
  });
  return sendSuccess(res, {
    message: 'Leave allocations retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.post('/leave/allocations', canManage, async (req, res) => {
  const input = allocationCreateSchema.parse(req.body);
  const data = await service.createAllocation(
    req.auth.session.company_id,
    input,
    req.auth.user.id,
  );
  await writeAudit(req, {
    action: 'leave_allocation.created',
    entityType: 'leave_allocation',
    entityPublicId: data.public_id,
    details: {
      employee_public_id: data.employee.public_id,
      leave_type: data.leave_type.code,
      cycle_start_date: data.cycle_start_date,
      entitlement_days: data.balance.allocated_days,
    },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Leave allocation created successfully', data });
});

router.post('/leave/allocations/apply-policy', canManage, async (req, res) => {
  const input = applyPolicySchema.parse(req.body);
  const data = await service.applyPolicy(req.auth.session.company_id, input, req.auth.user.id);
  await writeAudit(req, {
    action: 'leave_allocation.policy_applied',
    entityType: 'leave_policy',
    entityPublicId: data.policy.public_id,
    details: {
      employee_public_id: input.employee_public_id,
      created: data.created.map((row) => row.public_id),
      skipped: data.skipped.map((row) => row.leave_type_public_id),
    },
  });
  return sendSuccess(res, { message: 'Leave policy applied successfully', data });
});

router.post('/leave/allocations/:publicId/adjustments', canManage, async (req, res) => {
  const input = adjustmentSchema.parse(req.body);
  const data = await service.postAdjustment(
    req.auth.session.company_id,
    req.params.publicId,
    input,
    req.auth.user.id,
  );
  await writeAudit(req, {
    action: 'leave_allocation.adjusted',
    entityType: 'leave_allocation',
    entityPublicId: data.public_id,
    details: { days: input.days, reason: input.reason },
  });
  return sendSuccess(res, { message: 'Leave balance adjustment posted successfully', data });
});

router.get('/leave/allocations/:publicId/ledger', canRead, async (req, res) => {
  const data = await service.listLedger(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
    { canManageAll: await hasPermission(req, 'leave.manage') },
  );
  return sendSuccess(res, { message: 'Leave ledger retrieved successfully', data });
});

router.get('/leave/balances', canRead, async (req, res) => {
  const query = z
    .object({
      employee_public_id: z.string().uuid().optional(),
      leave_type_public_id: z.string().uuid().optional(),
    })
    .parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const canManageAll = await hasPermission(req, 'leave.manage');

  let employeeId;
  if (!canManageAll) {
    const own = await applicationsService.resolveOwnEmployee(
      req.auth.session.company_id,
      req.auth.user.id,
    );
    employeeId = own.id;
  }

  const result = await service.listBalances(req.auth.session.company_id, {
    page,
    pageSize,
    employeeId,
    employeePublicId: canManageAll ? query.employee_public_id : undefined,
    leaveTypePublicId: query.leave_type_public_id,
  });
  return sendSuccess(res, {
    message: 'Leave balances retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

// ── Leave applications ───────────────────────────────────────────────────────

router.get('/leave/applications', canRead, async (req, res) => {
  const query = applicationListQuerySchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const canManageAll = await hasPermission(req, 'leave.manage');

  let employeeId;
  if (!canManageAll) {
    const own = await applicationsService.resolveOwnEmployee(
      req.auth.session.company_id,
      req.auth.user.id,
    );
    employeeId = own.id;
  }

  const result = await applicationsService.listApplications(req.auth.session.company_id, {
    page,
    pageSize,
    status: query.status,
    employeeId,
    employeePublicId: canManageAll ? query.employee_public_id : undefined,
    leaveTypePublicId: query.leave_type_public_id,
    from: query.from,
    to: query.to,
  });
  return sendSuccess(res, {
    message: 'Leave applications retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.post('/leave/applications', canApply, async (req, res) => {
  const input = applicationCreateSchema.parse(req.body);
  const companyId = req.auth.session.company_id;
  const canManage = await hasPermission(req, 'leave.manage');
  const data = await applicationsService.submitApplication(companyId, req.auth.user, input, {
    canManage,
  });
  await writeAudit(req, {
    action: 'leave_application.submitted',
    entityType: 'leave_application',
    entityPublicId: data.public_id,
    details: {
      employee_public_id: data.employee.public_id,
      leave_type: data.leave_type.code,
      start_date: data.start_date,
      end_date: data.end_date,
      total_days: data.total_days,
    },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Leave application submitted successfully', data });
});

router.get('/leave/applications/:publicId', canRead, async (req, res) => {
  const data = await applicationsService.getApplication(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
    { canViewAll: await hasPermission(req, 'leave.manage') },
  );
  return sendSuccess(res, { message: 'Leave application retrieved successfully', data });
});

router.post('/leave/applications/:publicId/cancel', sessionAuth, async (req, res) => {
  const input = applicationCancelSchema.parse(req.body ?? {});
  const data = await applicationsService.cancelApplication(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
    { comments: input.comments ?? null, canManage: await hasPermission(req, 'leave.manage') },
  );
  await writeAudit(req, {
    action: 'leave_application.cancelled',
    entityType: 'leave_application',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Leave application cancelled successfully', data });
});

router.post('/leave/applications/:publicId/resubmit', sessionAuth, async (req, res) => {
  const input = applicationResubmitSchema.parse(req.body ?? {});
  const data = await applicationsService.resubmitApplication(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
    input,
  );
  await writeAudit(req, {
    action: 'leave_application.resubmitted',
    entityType: 'leave_application',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Leave application resubmitted successfully', data });
});

// This module is loaded so the leave approval handler is registered with
// the approval engine (leave.effects.js import above).

export default router;
