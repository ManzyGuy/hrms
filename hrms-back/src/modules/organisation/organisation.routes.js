import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { writeAudit } from '../../utils/audit.js';
import * as service from './organisation.service.js';

const router = express.Router();

const canRead = [sessionAuth, requirePermission('organisation.read')];
const canManage = [sessionAuth, requirePermission('organisation.manage')];

const searchSchema = z.object({
  search: z.string().trim().max(100).optional(),
});

const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  branch_public_id: z.string().uuid().optional(),
});

const companyUpdateSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  registration_info: z.string().max(2000).nullable().optional(),
  address: z.string().max(2000).nullable().optional(),
  contact_details: z.record(z.string(), z.unknown()).nullable().optional(),
  currency: z.string().trim().min(3).max(10).optional(),
  timezone: z.string().trim().min(1).max(50).optional(),
});

const branchCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
  location: z.string().trim().max(255).nullable().optional(),
});

const branchUpdateSchema = branchCreateSchema.partial();

const departmentCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
  branch_public_id: z.string().uuid().nullable().optional(),
});

const departmentUpdateSchema = departmentCreateSchema.partial();

const designationCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
});

const designationUpdateSchema = designationCreateSchema.partial();

// ── Company ──────────────────────────────────────────────────────────────────

router.get('/companies/current', canRead, async (req, res) => {
  const data = await service.getCurrentCompany(req.auth.session.company_id);
  return sendSuccess(res, { message: 'Company retrieved successfully', data });
});

router.patch('/companies/current', canManage, async (req, res) => {
  const input = companyUpdateSchema.parse(req.body);
  const data = await service.updateCurrentCompany(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'company.updated',
    entityType: 'company',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Company updated successfully', data });
});

// ── Branches ─────────────────────────────────────────────────────────────────

router.get('/branches', canRead, async (req, res) => {
  const { search } = searchSchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listBranches(req.auth.session.company_id, { page, pageSize, search });
  return sendSuccess(res, {
    message: 'Branches retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/branches/:publicId', canRead, async (req, res) => {
  const data = await service.getBranch(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Branch retrieved successfully', data });
});

router.post('/branches', canManage, async (req, res) => {
  const input = branchCreateSchema.parse(req.body);
  const data = await service.createBranch(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'branch.created',
    entityType: 'branch',
    entityPublicId: data.public_id,
    details: { name: data.name, code: data.code },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Branch created successfully', data });
});

router.patch('/branches/:publicId', canManage, async (req, res) => {
  const input = branchUpdateSchema.parse(req.body);
  const data = await service.updateBranch(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'branch.updated',
    entityType: 'branch',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Branch updated successfully', data });
});

router.delete('/branches/:publicId', canManage, async (req, res) => {
  const data = await service.deactivateBranch(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'branch.deactivated',
    entityType: 'branch',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Branch deactivated successfully', data });
});

// ── Departments ──────────────────────────────────────────────────────────────

router.get('/departments', canRead, async (req, res) => {
  const { search, branch_public_id: branchPublicId } = listQuerySchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listDepartments(req.auth.session.company_id, {
    page,
    pageSize,
    search,
    branch_public_id: branchPublicId,
  });
  return sendSuccess(res, {
    message: 'Departments retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/departments/:publicId', canRead, async (req, res) => {
  const data = await service.getDepartment(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Department retrieved successfully', data });
});

router.post('/departments', canManage, async (req, res) => {
  const input = departmentCreateSchema.parse(req.body);
  const data = await service.createDepartment(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'department.created',
    entityType: 'department',
    entityPublicId: data.public_id,
    details: { name: data.name, code: data.code },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Department created successfully', data });
});

router.patch('/departments/:publicId', canManage, async (req, res) => {
  const input = departmentUpdateSchema.parse(req.body);
  const data = await service.updateDepartment(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'department.updated',
    entityType: 'department',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Department updated successfully', data });
});

router.delete('/departments/:publicId', canManage, async (req, res) => {
  const data = await service.deactivateDepartment(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'department.deactivated',
    entityType: 'department',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Department deactivated successfully', data });
});

// ── Designations ─────────────────────────────────────────────────────────────

router.get('/designations', canRead, async (req, res) => {
  const { search } = searchSchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listDesignations(req.auth.session.company_id, { page, pageSize, search });
  return sendSuccess(res, {
    message: 'Designations retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/designations/:publicId', canRead, async (req, res) => {
  const data = await service.getDesignation(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Designation retrieved successfully', data });
});

router.post('/designations', canManage, async (req, res) => {
  const input = designationCreateSchema.parse(req.body);
  const data = await service.createDesignation(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'designation.created',
    entityType: 'designation',
    entityPublicId: data.public_id,
    details: { name: data.name, code: data.code },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Designation created successfully', data });
});

router.patch('/designations/:publicId', canManage, async (req, res) => {
  const input = designationUpdateSchema.parse(req.body);
  const data = await service.updateDesignation(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'designation.updated',
    entityType: 'designation',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Designation updated successfully', data });
});

router.delete('/designations/:publicId', canManage, async (req, res) => {
  const data = await service.deactivateDesignation(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'designation.deactivated',
    entityType: 'designation',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Designation deactivated successfully', data });
});

// ── Employment types ─────────────────────────────────────────────────────────

const employmentTypeCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
});

const employmentTypeUpdateSchema = employmentTypeCreateSchema.partial();

router.get('/employment-types', canRead, async (req, res) => {
  const { search } = searchSchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listEmploymentTypes(req.auth.session.company_id, { page, pageSize, search });
  return sendSuccess(res, {
    message: 'Employment types retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/employment-types/:publicId', canRead, async (req, res) => {
  const data = await service.getEmploymentType(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Employment type retrieved successfully', data });
});

router.post('/employment-types', canManage, async (req, res) => {
  const input = employmentTypeCreateSchema.parse(req.body);
  const data = await service.createEmploymentType(req.auth.session.company_id, input);
  await writeAudit(req, {
    action: 'employment_type.created',
    entityType: 'employment_type',
    entityPublicId: data.public_id,
    details: { name: data.name, code: data.code },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Employment type created successfully', data });
});

router.patch('/employment-types/:publicId', canManage, async (req, res) => {
  const input = employmentTypeUpdateSchema.parse(req.body);
  const data = await service.updateEmploymentType(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'employment_type.updated',
    entityType: 'employment_type',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Employment type updated successfully', data });
});

router.delete('/employment-types/:publicId', canManage, async (req, res) => {
  const data = await service.deactivateEmploymentType(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'employment_type.deactivated',
    entityType: 'employment_type',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Employment type deactivated successfully', data });
});

export default router;
