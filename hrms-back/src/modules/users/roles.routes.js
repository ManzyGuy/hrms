import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { sendSuccess } from '../../utils/response.js';
import { writeAudit } from '../../utils/audit.js';
import * as service from './roles.service.js';

const router = express.Router();

const canRead = [sessionAuth, requirePermission('roles.read')];
const canManage = [sessionAuth, requirePermission('roles.manage')];

const roleCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .transform((value) => value.toUpperCase()),
  description: z.string().max(1000).nullable().optional(),
});

const roleUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .transform((value) => value.toUpperCase())
    .optional(),
  description: z.string().max(1000).nullable().optional(),
  is_active: z.boolean().optional(),
});

const permissionReplaceSchema = z.object({
  permission_codes: z.array(z.string().trim().min(1).max(100)).max(200),
});

const permissionAddSchema = z.object({
  permission_code: z.string().trim().min(1).max(100),
});

router.get('/permissions', canRead, async (_req, res) => {
  const data = await service.listPermissions();
  return sendSuccess(res, { message: 'Permissions retrieved successfully', data });
});

router.get('/roles', canRead, async (req, res) => {
  const data = await service.listRoles(req.auth.session.company_id);
  return sendSuccess(res, { message: 'Roles retrieved successfully', data });
});

router.get('/roles/:publicId', canRead, async (req, res) => {
  const data = await service.getRole(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Role retrieved successfully', data });
});

router.post('/roles', canManage, async (req, res) => {
  const input = roleCreateSchema.parse(req.body);
  const data = await service.createRole(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'role.created',
    entityType: 'role',
    entityPublicId: data.public_id,
    details: { name: data.name, code: data.code },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Role created successfully', data });
});

router.patch('/roles/:publicId', canManage, async (req, res) => {
  const input = roleUpdateSchema.parse(req.body);
  const data = await service.updateRole(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'role.updated',
    entityType: 'role',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Role updated successfully', data });
});

router.put('/roles/:publicId/permissions', canManage, async (req, res) => {
  const input = permissionReplaceSchema.parse(req.body);
  const data = await service.replaceRolePermissions(
    req.auth.session.company_id,
    req.params.publicId,
    input.permission_codes,
  );
  await writeAudit(req, {
    action: 'role.permissions_replaced',
    entityType: 'role',
    entityPublicId: data.public_id,
    details: { count: input.permission_codes.length },
  });
  return sendSuccess(res, { message: 'Role permissions updated successfully', data });
});

router.post('/roles/:publicId/permissions', canManage, async (req, res) => {
  const input = permissionAddSchema.parse(req.body);
  const data = await service.addRolePermission(
    req.auth.session.company_id,
    req.params.publicId,
    input.permission_code,
  );
  await writeAudit(req, {
    action: 'role.permission_assigned',
    entityType: 'role',
    entityPublicId: data.public_id,
    details: { permission_code: input.permission_code },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Permission assigned successfully', data });
});

router.delete('/roles/:publicId/permissions/:permissionCode', canManage, async (req, res) => {
  const data = await service.removeRolePermission(
    req.auth.session.company_id,
    req.params.publicId,
    req.params.permissionCode,
  );
  await writeAudit(req, {
    action: 'role.permission_removed',
    entityType: 'role',
    entityPublicId: data.public_id,
    details: { permission_code: req.params.permissionCode },
  });
  return sendSuccess(res, { message: 'Permission removed successfully', data });
});

export default router;
