import express from 'express';
import { z } from 'zod';
import env from '../../config/env.js';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission, requireAnyPermission } from '../../middleware/requirePermission.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { writeAudit } from '../../utils/audit.js';
import { BadRequestError } from '../../utils/errors.js';
import * as service from './documents.service.js';

const router = express.Router();

const canRead = [sessionAuth, requirePermission('documents.read')];
const canUpload = [sessionAuth, requirePermission('documents.upload')];
const canManage = [sessionAuth, requirePermission('documents.manage')];
const canReadEmployeeDocs = [
  sessionAuth,
  requireAnyPermission(['documents.read', 'employees.read_self']),
];

const rawBody = express.raw({ type: () => true, limit: env.DOCUMENT_MAX_BYTES });

const categoryCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
  description: z.string().max(2000).nullable().optional(),
});

const categoryUpdateSchema = categoryCreateSchema.partial().extend({
  is_active: z.boolean().optional(),
});

const uploadQuerySchema = z.object({
  filename: z.string().trim().min(1).max(255).optional(),
  category_public_id: z.string().uuid().optional(),
  access_classification: z.enum(['public', 'internal', 'confidential', 'restricted']).optional(),
  employee_public_id: z.string().uuid().optional(),
});

const uploadJsonSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  mime_type: z.string().trim().min(1).max(100),
  content_base64: z.string().min(1),
  category_public_id: z.string().uuid().optional(),
  access_classification: z.enum(['public', 'internal', 'confidential', 'restricted']).optional(),
  employee_public_id: z.string().uuid().optional(),
});

const documentUpdateSchema = z.object({
  access_classification: z.enum(['public', 'internal', 'confidential', 'restricted']).optional(),
  category_public_id: z.string().uuid().nullable().optional(),
});

const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  category_public_id: z.string().uuid().optional(),
  upload_status: z.enum(['quarantined', 'available', 'rejected']).optional(),
  access_classification: z.enum(['public', 'internal', 'confidential', 'restricted']).optional(),
});

// ── Categories ───────────────────────────────────────────────────────────────

router.get('/document-categories', canRead, async (req, res) => {
  const data = await service.listCategories(req.auth.session.company_id);
  return sendSuccess(res, { message: 'Document categories retrieved successfully', data });
});

router.post('/document-categories', canManage, async (req, res) => {
  const input = categoryCreateSchema.parse(req.body);
  const data = await service.createCategory(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'document_category.created',
    entityType: 'document_category',
    entityPublicId: data.public_id,
    details: { code: data.code, name: data.name },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Document category created successfully', data });
});

router.patch('/document-categories/:publicId', canManage, async (req, res) => {
  const input = categoryUpdateSchema.parse(req.body);
  const data = await service.updateCategory(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'document_category.updated',
    entityType: 'document_category',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Document category updated successfully', data });
});

router.delete('/document-categories/:publicId', canManage, async (req, res) => {
  const data = await service.deactivateCategory(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'document_category.deactivated',
    entityType: 'document_category',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Document category deactivated successfully', data });
});

// ── Documents ────────────────────────────────────────────────────────────────

router.get('/documents', canRead, async (req, res) => {
  const query = listQuerySchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listDocuments(req.auth.session.company_id, { page, pageSize, ...query });
  return sendSuccess(res, {
    message: 'Documents retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.post('/documents', canUpload, rawBody, async (req, res) => {
  let buffer;
  let originalFilename;
  let mimeType;
  let categoryPublicId;
  let accessClassification;
  let employeePublicId;

  if (Buffer.isBuffer(req.body)) {
    // Binary upload: metadata comes from the query string.
    const query = uploadQuerySchema.parse(req.query);
    buffer = req.body;
    originalFilename = query.filename || req.get('x-filename') || 'document';
    mimeType = (req.get('content-type') || '').split(';')[0].trim();
    categoryPublicId = query.category_public_id;
    accessClassification = query.access_classification;
    employeePublicId = query.employee_public_id;
  } else {
    // JSON upload with base64 content.
    const input = uploadJsonSchema.parse(req.body);
    buffer = Buffer.from(input.content_base64, 'base64');
    originalFilename = input.filename;
    mimeType = input.mime_type;
    categoryPublicId = input.category_public_id;
    accessClassification = input.access_classification;
    employeePublicId = input.employee_public_id;
  }

  if (!mimeType) throw new BadRequestError('MIME type is required');

  const result = await service.uploadDocument(req.auth.session.company_id, req.auth.user, {
    buffer,
    originalFilename,
    mimeType,
    categoryPublicId,
    accessClassification,
    employeePublicId,
  });

  await writeAudit(req, {
    action: 'document.uploaded',
    entityType: 'document',
    entityPublicId: result.document.public_id,
    details: {
      original_filename: result.document.original_filename,
      mime_type: result.document.mime_type,
      file_size: result.document.file_size,
      access_classification: result.document.access_classification,
      employee_public_id: result.employee_public_id,
    },
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Document uploaded successfully',
    data: result,
  });
});

router.get('/documents/:publicId', canRead, async (req, res) => {
  const data = await service.getDocument(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Document retrieved successfully', data });
});

router.get('/documents/:publicId/download', sessionAuth, async (req, res) => {
  const { document, buffer } = await service.getDocumentForDownload(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
  );
  await writeAudit(req, {
    action: 'document.downloaded',
    entityType: 'document',
    entityPublicId: document.public_id,
    details: { original_filename: document.original_filename },
  });
  res.setHeader('Content-Type', document.mime_type);
  res.setHeader('Content-Length', buffer.length);
  res.setHeader('Content-Disposition', `attachment; filename="${document.original_filename.replace(/[\r\n"]/g, '_')}"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.send(buffer);
});

router.patch('/documents/:publicId', canManage, async (req, res) => {
  const input = documentUpdateSchema.parse(req.body);
  const data = await service.updateDocument(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'document.updated',
    entityType: 'document',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Document updated successfully', data });
});

// ── Employee documents ───────────────────────────────────────────────────────

router.get('/employees/:publicId/documents', canReadEmployeeDocs, async (req, res) => {
  const data = await service.listEmployeeDocuments(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
  );
  return sendSuccess(res, { message: 'Employee documents retrieved successfully', data });
});

router.delete('/employees/:publicId/documents/:documentPublicId', canManage, async (req, res) => {
  const data = await service.unlinkEmployeeDocument(
    req.auth.session.company_id,
    req.params.publicId,
    req.params.documentPublicId,
  );
  await writeAudit(req, {
    action: 'document.unlinked',
    entityType: 'employee',
    entityPublicId: req.params.publicId,
    details: { document_public_id: req.params.documentPublicId },
  });
  return sendSuccess(res, { message: 'Document unlinked from employee successfully', data });
});

export default router;
