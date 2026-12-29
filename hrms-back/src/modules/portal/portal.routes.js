import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { writeAudit } from '../../utils/audit.js';
import { ForbiddenError } from '../../utils/errors.js';
import * as employeesService from '../employees/employees.service.js';
import * as documentsService from '../documents/documents.service.js';
import * as announcementsService from '../announcements/announcements.service.js';
import * as leaveService from '../leave/leave.service.js';
import * as applicationsService from '../leave/leaveApplications.service.js';

const router = express.Router();

async function ownEmployee(req) {
  return applicationsService.resolveOwnEmployee(req.auth.session.company_id, req.auth.user.id);
}

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date');

const applicationCreateSchema = z.object({
  leave_type_public_id: z.string().uuid(),
  start_date: dateString,
  end_date: dateString,
  start_day_type: z.enum(['full', 'first_half', 'second_half']).optional(),
  end_day_type: z.enum(['full', 'first_half', 'second_half']).optional(),
  reason: z.string().max(2000).nullable().optional(),
  covering_employee_public_id: z.string().uuid().nullable().optional(),
  supporting_document_public_id: z.string().uuid().nullable().optional(),
});

const applicationResubmitSchema = z.object({
  start_date: dateString.optional(),
  end_date: dateString.optional(),
  start_day_type: z.enum(['full', 'first_half', 'second_half']).optional(),
  end_day_type: z.enum(['full', 'first_half', 'second_half']).optional(),
  reason: z.string().max(2000).nullable().optional(),
});

const statusQuery = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'returned', 'cancelled']).optional(),
});

// Verify the application belongs to the signed-in employee.
async function requireOwnApplication(req) {
  const employee = await ownEmployee(req);
  const application = await applicationsService.getApplication(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
    { canViewAll: true },
  );
  if (application.employee.public_id !== employee.public_id) {
    throw new ForbiddenError('You can only access your own leave applications');
  }
  return application;
}

// ── Profile ──────────────────────────────────────────────────────────────────

router.get('/portal/profile', sessionAuth, async (req, res) => {
  const employee = await ownEmployee(req);
  const data = await employeesService.getEmployeeProfile(
    req.auth.session.company_id,
    employee.public_id,
    { canReadSensitive: false }
  );
  return sendSuccess(res, { message: 'Profile retrieved successfully', data });
});

// ── Profile edit ──────────────────────────────────────────────────────────────

router.patch('/portal/profile', sessionAuth, async (req, res) => {
  const employee = await ownEmployee(req);
  const allowedFields = [
    'first_name',
    'last_name',
    'middle_name',
    'date_of_birth',
    'gender',
    'marital_status',
    'nationality',
  ];
  const payload = {};
  for (const field of allowedFields) {
    if (field in req.body) payload[field] = req.body[field];
  }
  if (Object.keys(payload).length === 0) {
    return sendSuccess(res, { message: 'No fields to update', data: {} });
  }
  const data = await employeesService.updateEmployee(
    req.auth.session.company_id,
    employee.public_id,
    payload,
    { canReadSensitive: false }
  );
  return sendSuccess(res, { message: 'Profile updated successfully', data });
});

// ── Leave ────────────────────────────────────────────────────────────────────

router.get('/portal/leave/balances', sessionAuth, async (req, res) => {
  const employee = await ownEmployee(req);
  const { page, pageSize } = parsePagination(req.query);
  const result = await leaveService.listBalances(req.auth.session.company_id, {
    page,
    pageSize,
    employeeId: employee.id,
  });
  return sendSuccess(res, {
    message: 'Leave balances retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/portal/leave/applications', sessionAuth, async (req, res) => {
  const employee = await ownEmployee(req);
  const query = statusQuery.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await applicationsService.listApplications(req.auth.session.company_id, {
    page,
    pageSize,
    status: query.status,
    employeeId: employee.id,
  });
  return sendSuccess(res, {
    message: 'Leave applications retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.post('/portal/leave/applications', sessionAuth, requirePermission('leave.apply'), async (req, res) => {
  const input = applicationCreateSchema.parse(req.body);
  const data = await applicationsService.submitApplication(
    req.auth.session.company_id,
    req.auth.user,
    input,
    { canManage: false },
  );
  await writeAudit(req, {
    action: 'leave_application.submitted',
    entityType: 'leave_application',
    entityPublicId: data.public_id,
    details: {
      leave_type: data.leave_type.code,
      start_date: data.start_date,
      end_date: data.end_date,
      total_days: data.total_days,
    },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Leave application submitted successfully', data });
});

router.get('/portal/leave/applications/:publicId', sessionAuth, async (req, res) => {
  const data = await requireOwnApplication(req);
  return sendSuccess(res, { message: 'Leave application retrieved successfully', data });
});

router.post('/portal/leave/applications/:publicId/cancel', sessionAuth, async (req, res) => {
  await requireOwnApplication(req);
  const data = await applicationsService.cancelApplication(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
    { canManage: false },
  );
  await writeAudit(req, {
    action: 'leave_application.cancelled',
    entityType: 'leave_application',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Leave application cancelled successfully', data });
});

router.post('/portal/leave/applications/:publicId/resubmit', sessionAuth, async (req, res) => {
  await requireOwnApplication(req);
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

// ── Announcements and documents ──────────────────────────────────────────────

router.get('/portal/announcements', sessionAuth, async (req, res) => {
  const { page, pageSize } = parsePagination(req.query);
  const result = await announcementsService.listPublishedForUser(
    req.auth.session.company_id,
    req.auth.user.id,
    { page, pageSize },
  );
  return sendSuccess(res, {
    message: 'Announcements retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/portal/documents', sessionAuth, async (req, res) => {
  const employee = await ownEmployee(req);
  const data = await documentsService.listEmployeeDocuments(
    req.auth.session.company_id,
    employee.public_id,
    req.auth.user,
  );
  return sendSuccess(res, { message: 'Documents retrieved successfully', data });
});

// ── Document categories (employee self-service) ────────────────────────────────

router.get('/portal/document-categories', sessionAuth, async (req, res) => {
  const data = await documentsService.listCategories(req.auth.session.company_id);
  return sendSuccess(res, { message: 'Document categories retrieved successfully', data });
});

// ── Document upload (employee self-service) ────────────────────────────────────

router.post('/portal/documents', sessionAuth, async (req, res) => {
  const employee = await ownEmployee(req);
  const input = z
    .object({
      filename: z.string().trim().min(1).max(255),
      mime_type: z.string().trim().min(1).max(100),
      content_base64: z.string().min(1),
      category_public_id: z.string().uuid().optional(),
      access_classification: z.enum(['public', 'internal', 'confidential', 'restricted']).optional(),
    })
    .parse(req.body);

  const buffer = Buffer.from(input.content_base64, 'base64');
  const result = await documentsService.uploadDocument(req.auth.session.company_id, req.auth.user, {
    buffer,
    originalFilename: input.filename,
    mimeType: input.mime_type,
    categoryPublicId: input.category_public_id,
    accessClassification: input.access_classification,
    employeePublicId: employee.public_id,
  });
  await writeAudit(req, {
    action: 'document.uploaded',
    entityType: 'document',
    entityPublicId: result.document.public_id,
    details: {
      original_filename: result.document.original_filename,
      mime_type: result.document.mime_type,
      file_size: result.document.file_size,
      employee_public_id: employee.public_id,
    },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Document uploaded successfully', data: result });
});

export default router;
