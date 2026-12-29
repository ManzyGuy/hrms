import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { writeAudit } from '../../utils/audit.js';
import * as service from './users.service.js';

const router = express.Router();

const canRead = [sessionAuth, requirePermission('users.read')];
const canManage = [sessionAuth, requirePermission('users.manage')];
const canManageRoles = [sessionAuth, requirePermission('roles.manage')];

const passwordSchema = z.string().min(12).max(256);

const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
});

const userCreateSchema = z.object({
  email: z.string().trim().email().max(255),
  password: passwordSchema,
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().min(1).max(100),
  role_public_ids: z.array(z.string().uuid()).max(20).optional(),
});

const userUpdateSchema = z.object({
  email: z.string().trim().email().max(255).optional(),
  first_name: z.string().trim().min(1).max(100).optional(),
  last_name: z.string().trim().min(1).max(100).optional(),
  is_platform_admin: z.boolean().optional(),
});

const membershipCreateSchema = z.object({
  company_public_id: z.string().uuid().optional(),
});

const roleAssignSchema = z.object({
  role_public_id: z.string().uuid(),
});

router.get('/users', canRead, async (req, res) => {
  const { search } = listQuerySchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listUsers(req.auth.session.company_id, { page, pageSize, search });
  return sendSuccess(res, {
    message: 'Users retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/users/:publicId', canRead, async (req, res) => {
  const data = await service.getUser(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'User retrieved successfully', data });
});

router.post('/users', canManage, async (req, res) => {
  const input = userCreateSchema.parse(req.body);
  const data = await service.createUser(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'user.created',
    entityType: 'user',
    entityPublicId: data.public_id,
    details: { email: data.email },
  });
  return sendSuccess(res, { statusCode: 201, message: 'User created successfully', data });
});

router.patch('/users/:publicId', canManage, async (req, res) => {
  const input = userUpdateSchema.parse(req.body);
  const data = await service.updateUser(
    req.auth.session.company_id,
    req.params.publicId,
    input,
    req.auth.user,
  );
  await writeAudit(req, {
    action: 'user.updated',
    entityType: 'user',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'User updated successfully', data });
});

router.post('/users/:publicId/activate', canManage, async (req, res) => {
  const data = await service.setUserActive(
    req.auth.session.company_id,
    req.params.publicId,
    true,
    req.auth.user,
  );
  await writeAudit(req, {
    action: 'user.activated',
    entityType: 'user',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'User activated successfully', data });
});

router.post('/users/:publicId/deactivate', canManage, async (req, res) => {
  const data = await service.setUserActive(
    req.auth.session.company_id,
    req.params.publicId,
    false,
    req.auth.user,
  );
  await writeAudit(req, {
    action: 'user.deactivated',
    entityType: 'user',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'User deactivated successfully', data });
});

router.get('/users/:publicId/memberships', canRead, async (req, res) => {
  const data = await service.listUserMemberships(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Memberships retrieved successfully', data });
});

router.post('/users/:publicId/memberships', canManage, async (req, res) => {
  const input = membershipCreateSchema.parse(req.body);
  const data = await service.addUserMembership(
    req.auth.user,
    req.auth.session.company_id,
    req.params.publicId,
    input.company_public_id,
  );
  await writeAudit(req, {
    action: 'membership.created',
    entityType: 'membership',
    entityPublicId: data.membership_public_id,
    details: { user_public_id: data.user_public_id },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Membership created successfully', data });
});

router.delete('/memberships/:publicId', canManage, async (req, res) => {
  const data = await service.removeMembership(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user,
  );
  await writeAudit(req, {
    action: 'membership.removed',
    entityType: 'membership',
    entityPublicId: data.membership_public_id,
  });
  return sendSuccess(res, { message: 'Membership removed successfully', data });
});

router.get('/memberships/:publicId/roles', canRead, async (req, res) => {
  const data = await service.listMembershipRoles(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Membership roles retrieved successfully', data });
});

router.post('/memberships/:publicId/roles', canManageRoles, async (req, res) => {
  const input = roleAssignSchema.parse(req.body);
  const data = await service.assignMembershipRole(
    req.auth.session.company_id,
    req.params.publicId,
    input.role_public_id,
  );
  await writeAudit(req, {
    action: 'membership.role_assigned',
    entityType: 'membership',
    entityPublicId: req.params.publicId,
    details: { role_public_id: input.role_public_id },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Role assigned successfully', data });
});

router.delete('/memberships/:publicId/roles/:rolePublicId', canManageRoles, async (req, res) => {
  const data = await service.removeMembershipRole(
    req.auth.session.company_id,
    req.params.publicId,
    req.params.rolePublicId,
  );
  await writeAudit(req, {
    action: 'membership.role_removed',
    entityType: 'membership',
    entityPublicId: req.params.publicId,
    details: { role_public_id: req.params.rolePublicId },
  });
  return sendSuccess(res, { message: 'Role removed successfully', data });
});

export default router;
