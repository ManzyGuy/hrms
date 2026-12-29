import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission, requireAnyPermission } from '../../middleware/requirePermission.js';
import PermissionModel from '../users/models/PermissionModel.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { writeAudit } from '../../utils/audit.js';
import * as service from './announcements.service.js';

const router = express.Router();

const canRead = [
  sessionAuth,
  requireAnyPermission(['announcements.read', 'announcements.manage']),
];
const canManage = [sessionAuth, requirePermission('announcements.manage')];

async function canManageAnnouncements(req) {
  return PermissionModel.userHasPermission(
    req.auth.user.id,
    req.auth.session.company_id,
    'announcements.manage',
  );
}

const dateTimeString = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date/time');

const audienceSchema = z.object({
  target_type: z.enum(['all', 'branch', 'department', 'designation', 'employment_type', 'user']),
  target_public_id: z.string().uuid().nullable().optional(),
}).refine(
  (value) => value.target_type === 'all' || !!value.target_public_id,
  'target_public_id is required for this target type',
);

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().min(1).max(50000),
  summary: z.string().trim().max(500).nullable().optional(),
  publish_at: dateTimeString.nullable().optional(),
  expires_at: dateTimeString.nullable().optional(),
  is_pinned: z.boolean().optional(),
  status: z.enum(['draft', 'published']).optional(),
  audiences: z.array(audienceSchema).max(100).optional(),
});

const updateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().min(1).max(50000).optional(),
  summary: z.string().trim().max(500).nullable().optional(),
  publish_at: dateTimeString.nullable().optional(),
  expires_at: dateTimeString.nullable().optional(),
  is_pinned: z.boolean().optional(),
  status: z.enum(['draft', 'published', 'expired', 'archived']).optional(),
  audiences: z.array(audienceSchema).max(100).optional(),
});

const listQuerySchema = z.object({
  status: z.enum(['draft', 'published', 'expired', 'archived']).optional(),
  search: z.string().trim().max(100).optional(),
});

router.get('/announcements', canRead, async (req, res) => {
  const query = listQuerySchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listAnnouncements(
    req.auth.session.company_id,
    { page, pageSize, ...query },
    { canManage: await canManageAnnouncements(req) },
  );
  return sendSuccess(res, {
    message: 'Announcements retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.post('/announcements', canManage, async (req, res) => {
  const input = createSchema.parse(req.body);
  const data = await service.createAnnouncement(
    req.auth.session.company_id,
    req.auth.user,
    input,
  );
  await writeAudit(req, {
    action: 'announcement.created',
    entityType: 'announcement',
    entityPublicId: data.public_id,
    details: { title: data.title, status: data.status },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Announcement created successfully', data });
});

router.get('/announcements/:publicId', canRead, async (req, res) => {
  const data = await service.getAnnouncement(req.auth.session.company_id, req.params.publicId, {
    canManage: await canManageAnnouncements(req),
  });
  return sendSuccess(res, { message: 'Announcement retrieved successfully', data });
});

router.patch('/announcements/:publicId', canManage, async (req, res) => {
  const input = updateSchema.parse(req.body);
  const data = await service.updateAnnouncement(
    req.auth.session.company_id,
    req.params.publicId,
    input,
  );
  await writeAudit(req, {
    action: 'announcement.updated',
    entityType: 'announcement',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Announcement updated successfully', data });
});

router.post('/announcements/:publicId/publish', canManage, async (req, res) => {
  const data = await service.publishAnnouncement(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'announcement.published',
    entityType: 'announcement',
    entityPublicId: data.public_id,
    details: { title: data.title },
  });
  return sendSuccess(res, { message: 'Announcement published successfully', data });
});

router.post('/announcements/:publicId/archive', canManage, async (req, res) => {
  const data = await service.archiveAnnouncement(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'announcement.archived',
    entityType: 'announcement',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Announcement archived successfully', data });
});

export default router;
