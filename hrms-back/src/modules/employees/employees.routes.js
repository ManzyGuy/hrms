import express from 'express';
import { z } from 'zod';
import knex from '../../database/knex.js';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission, requireAnyPermission } from '../../middleware/requirePermission.js';
import PermissionModel from '../users/models/PermissionModel.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { writeAudit } from '../../utils/audit.js';
import { ForbiddenError } from '../../utils/errors.js';
import * as service from './employees.service.js';

const router = express.Router();

const canRead = [sessionAuth, requirePermission('employees.read')];
const canCreate = [sessionAuth, requirePermission('employees.create')];
const canUpdate = [sessionAuth, requirePermission('employees.update')];
const canReadProfile = [sessionAuth, requireAnyPermission(['employees.read', 'employees.read_self'])];

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date');

const optionalDate = dateString.nullable().optional();

const employeeCreateSchema = z.object({
  employee_number: z.string().trim().min(1).max(30).optional(),
  first_name: z.string().trim().min(1).max(100),
  middle_name: z.string().trim().max(100).nullable().optional(),
  last_name: z.string().trim().min(1).max(100),
  date_of_birth: optionalDate,
  gender: z.string().trim().max(30).nullable().optional(),
  marital_status: z.string().trim().max(30).nullable().optional(),
  nationality: z.string().trim().max(100).nullable().optional(),
  national_id: z.string().trim().min(1).max(100).nullable().optional(),
});

const employeeUpdateSchema = employeeCreateSchema.omit({ employee_number: true }).partial();

const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  branch_public_id: z.string().uuid().optional(),
  department_public_id: z.string().uuid().optional(),
  designation_public_id: z.string().uuid().optional(),
  status: z.string().trim().max(50).optional(),
});

const linkUserSchema = z.object({
  user_public_id: z.string().uuid(),
});

const contactSchema = z.object({
  contact_type: z.enum(['phone', 'email']),
  value: z.string().trim().min(1).max(255),
  is_primary: z.boolean().optional(),
});
const contactUpdateSchema = contactSchema.partial();

const addressSchema = z.object({
  address_type: z.enum(['residential', 'postal']),
  address_line1: z.string().trim().min(1).max(255),
  address_line2: z.string().trim().max(255).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  state: z.string().trim().max(100).nullable().optional(),
  postal_code: z.string().trim().max(50).nullable().optional(),
  country: z.string().trim().min(1).max(100).optional(),
});
const addressUpdateSchema = addressSchema.partial();

const emergencyContactSchema = z.object({
  full_name: z.string().trim().min(1).max(150),
  relationship: z.string().trim().max(100).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  email: z.string().trim().email().max(255).nullable().optional(),
});
const emergencyContactUpdateSchema = emergencyContactSchema.partial();

const dependantSchema = z.object({
  full_name: z.string().trim().min(1).max(150),
  relationship: z.string().trim().max(100).nullable().optional(),
  date_of_birth: optionalDate,
  gender: z.string().trim().max(30).nullable().optional(),
});
const dependantUpdateSchema = dependantSchema.partial();

const qualificationSchema = z.object({
  qualification_type: z.string().trim().min(1).max(100),
  institution: z.string().trim().max(200).nullable().optional(),
  year_of_completion: z.coerce.number().int().min(1900).max(2200).nullable().optional(),
  certificate_reference: z.string().trim().max(100).nullable().optional(),
});
const qualificationUpdateSchema = qualificationSchema.partial();

const experienceSchema = z.object({
  company_name: z.string().trim().min(1).max(200),
  job_title: z.string().trim().min(1).max(150),
  start_date: dateString,
  end_date: optionalDate,
  responsibilities: z.string().max(5000).nullable().optional(),
});
const experienceUpdateSchema = experienceSchema.partial();

const bankAccountSchema = z.object({
  bank_name: z.string().trim().min(1).max(100),
  branch_name: z.string().trim().max(100).nullable().optional(),
  account_name: z.string().trim().min(1).max(150),
  account_number: z.string().trim().min(4).max(64),
  is_primary: z.boolean().optional(),
});
const bankAccountUpdateSchema = z.object({
  bank_name: z.string().trim().min(1).max(100).optional(),
  branch_name: z.string().trim().max(100).nullable().optional(),
  account_name: z.string().trim().min(1).max(150).optional(),
  account_number: z.string().trim().min(4).max(64).optional(),
  is_primary: z.boolean().optional(),
});

const employmentRecordSchema = z.object({
  employment_type_public_id: z.string().uuid(),
  start_date: dateString,
  end_date: optionalDate,
  probation_start_date: optionalDate,
  probation_end_date: optionalDate,
  confirmation_date: optionalDate,
  contract_reference: z.string().trim().max(100).nullable().optional(),
  employment_status: z.string().trim().min(1).max(50).optional(),
});
const employmentRecordUpdateSchema = employmentRecordSchema.partial();

const assignmentSchema = z.object({
  employment_record_public_id: z.string().uuid(),
  branch_public_id: z.string().uuid().nullable().optional(),
  department_public_id: z.string().uuid().nullable().optional(),
  designation_public_id: z.string().uuid().nullable().optional(),
  grade_public_id: z.string().uuid().nullable().optional(),
  reports_to_employee_public_id: z.string().uuid().nullable().optional(),
  is_primary: z.boolean().optional(),
  effective_from: dateString,
  effective_to: optionalDate,
  assignment_status: z.string().trim().min(1).max(50).optional(),
  change_reason: z.string().trim().max(2000).nullable().optional(),
});
const assignmentUpdateSchema = assignmentSchema.omit({ employment_record_public_id: true }).partial();

async function hasPermission(req, code) {
  const companyId = req.auth.session.company_id;
  return PermissionModel.userHasPermission(req.auth.user.id, companyId, code);
}

async function canReadSensitive(req) {
  return hasPermission(req, 'employees.read_sensitive');
}

async function isOwnEmployee(req, employeePublicId) {
  const companyId = req.auth.session.company_id;
  const link = await knex('employee_accounts as ea')
    .join('employees as e', function () {
      this.on('ea.employee_id', 'e.id').andOn('ea.company_id', 'e.company_id');
    })
    .where({
      'ea.company_id': companyId,
      'ea.user_id': req.auth.user.id,
      'e.public_id': employeePublicId,
      'e.is_active': true,
    })
    .first('e.id');
  return !!link;
}

// ── Directory and profiles ───────────────────────────────────────────────────

router.get('/employees', canRead, async (req, res) => {
  const query = listQuerySchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listEmployees(req.auth.session.company_id, { page, pageSize, ...query });
  return sendSuccess(res, {
    message: 'Employees retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.post('/employees', canCreate, async (req, res) => {
  const input = employeeCreateSchema.parse(req.body);
  const data = await service.createEmployee(req.auth.session.company_id, input, {
    canReadSensitive: await canReadSensitive(req),
  });
  await writeAudit(req, {
    action: 'employee.created',
    entityType: 'employee',
    entityPublicId: data.public_id,
    details: { employee_number: data.employee_number, fields: Object.keys(input) },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Employee created successfully', data });
});

router.get('/employees/:publicId', canReadProfile, async (req, res) => {
  const companyId = req.auth.session.company_id;
  const hasBroadRead = await hasPermission(req, 'employees.read');
  if (!hasBroadRead && !(await isOwnEmployee(req, req.params.publicId))) {
    throw new ForbiddenError();
  }
  const sensitive = await canReadSensitive(req);
  const data = await service.getEmployeeProfile(companyId, req.params.publicId, {
    canReadSensitive: sensitive,
  });
  return sendSuccess(res, { message: 'Employee retrieved successfully', data });
});

router.patch('/employees/:publicId', canUpdate, async (req, res) => {
  const input = employeeUpdateSchema.parse(req.body);
  const data = await service.updateEmployee(req.auth.session.company_id, req.params.publicId, input, {
    canReadSensitive: await canReadSensitive(req),
  });
  await writeAudit(req, {
    action: 'employee.updated',
    entityType: 'employee',
    entityPublicId: data.public_id,
    details: { fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Employee updated successfully', data });
});

router.delete('/employees/:publicId', canUpdate, async (req, res) => {
  const data = await service.deactivateEmployee(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'employee.deactivated',
    entityType: 'employee',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'Employee deactivated successfully', data });
});

router.post('/employees/:publicId/linked-user', canUpdate, async (req, res) => {
  const input = linkUserSchema.parse(req.body);
  const companyId = req.auth.session.company_id;
  const data = await service.linkEmployeeUser(companyId, req.params.publicId, input.user_public_id);
  await writeAudit(req, {
    action: 'employee.user_linked',
    entityType: 'employee',
    entityPublicId: data.public_id,
    details: { user_public_id: input.user_public_id },
  });
  return sendSuccess(res, { message: 'User account linked successfully', data });
});

router.delete('/employees/:publicId/linked-user', canUpdate, async (req, res) => {
  const data = await service.unlinkEmployeeUser(req.auth.session.company_id, req.params.publicId);
  await writeAudit(req, {
    action: 'employee.user_unlinked',
    entityType: 'employee',
    entityPublicId: data.public_id,
  });
  return sendSuccess(res, { message: 'User account unlinked successfully', data });
});

// ── Sub-resources ────────────────────────────────────────────────────────────

const subResources = [
  { kind: 'contacts', path: 'contacts', create: contactSchema, update: contactUpdateSchema },
  { kind: 'addresses', path: 'addresses', create: addressSchema, update: addressUpdateSchema },
  {
    kind: 'emergency-contacts',
    path: 'emergency-contacts',
    create: emergencyContactSchema,
    update: emergencyContactUpdateSchema,
  },
  { kind: 'dependants', path: 'dependants', create: dependantSchema, update: dependantUpdateSchema },
  {
    kind: 'qualifications',
    path: 'qualifications',
    create: qualificationSchema,
    update: qualificationUpdateSchema,
  },
  { kind: 'experiences', path: 'experiences', create: experienceSchema, update: experienceUpdateSchema },
];

for (const resource of subResources) {
  router.get(`/employees/:publicId/${resource.path}`, canRead, async (req, res) => {
    const data = await service.listSubResource(
      req.auth.session.company_id,
      req.params.publicId,
      resource.kind,
    );
    return sendSuccess(res, { message: 'Records retrieved successfully', data });
  });

  router.post(`/employees/:publicId/${resource.path}`, canUpdate, async (req, res) => {
    const input = resource.create.parse(req.body);
    const data = await service.createSubResource(
      req.auth.session.company_id,
      req.params.publicId,
      resource.kind,
      input,
    );
    await writeAudit(req, {
      action: `employee.${resource.kind}.created`,
      entityType: 'employee',
      entityPublicId: req.params.publicId,
      details: { record_public_id: data.public_id },
    });
    return sendSuccess(res, { statusCode: 201, message: 'Record created successfully', data });
  });

  router.patch(`/employees/:publicId/${resource.path}/:itemPublicId`, canUpdate, async (req, res) => {
    const input = resource.update.parse(req.body);
    const data = await service.updateSubResource(
      req.auth.session.company_id,
      req.params.publicId,
      resource.kind,
      req.params.itemPublicId,
      input,
    );
    await writeAudit(req, {
      action: `employee.${resource.kind}.updated`,
      entityType: 'employee',
      entityPublicId: req.params.publicId,
      details: { record_public_id: data.public_id, fields: Object.keys(input) },
    });
    return sendSuccess(res, { message: 'Record updated successfully', data });
  });

  router.delete(`/employees/:publicId/${resource.path}/:itemPublicId`, canUpdate, async (req, res) => {
    const data = await service.deleteSubResource(
      req.auth.session.company_id,
      req.params.publicId,
      resource.kind,
      req.params.itemPublicId,
    );
    await writeAudit(req, {
      action: `employee.${resource.kind}.removed`,
      entityType: 'employee',
      entityPublicId: req.params.publicId,
      details: { record_public_id: data.public_id },
    });
    return sendSuccess(res, { message: 'Record removed successfully', data });
  });
}

// ── Bank accounts ────────────────────────────────────────────────────────────

router.get('/employees/:publicId/bank-accounts', canRead, async (req, res) => {
  const data = await service.listBankAccounts(req.auth.session.company_id, req.params.publicId, {
    canReadSensitive: await canReadSensitive(req),
  });
  return sendSuccess(res, { message: 'Bank accounts retrieved successfully', data });
});

router.post('/employees/:publicId/bank-accounts', canUpdate, async (req, res) => {
  const input = bankAccountSchema.parse(req.body);
  const data = await service.createBankAccount(req.auth.session.company_id, req.params.publicId, input, {
    canReadSensitive: await canReadSensitive(req),
  });
  await writeAudit(req, {
    action: 'employee.bank_account.created',
    entityType: 'employee',
    entityPublicId: req.params.publicId,
    details: { record_public_id: data.public_id, account_number_last4: data.account_number_last4 },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Bank account created successfully', data });
});

router.patch('/employees/:publicId/bank-accounts/:itemPublicId', canUpdate, async (req, res) => {
  const input = bankAccountUpdateSchema.parse(req.body);
  const data = await service.updateBankAccount(
    req.auth.session.company_id,
    req.params.publicId,
    req.params.itemPublicId,
    input,
    { canReadSensitive: await canReadSensitive(req) },
  );
  await writeAudit(req, {
    action: 'employee.bank_account.updated',
    entityType: 'employee',
    entityPublicId: req.params.publicId,
    details: { record_public_id: data.public_id, fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Bank account updated successfully', data });
});

router.delete('/employees/:publicId/bank-accounts/:itemPublicId', canUpdate, async (req, res) => {
  const data = await service.deactivateBankAccount(
    req.auth.session.company_id,
    req.params.publicId,
    req.params.itemPublicId,
  );
  await writeAudit(req, {
    action: 'employee.bank_account.deactivated',
    entityType: 'employee',
    entityPublicId: req.params.publicId,
    details: { record_public_id: data.public_id },
  });
  return sendSuccess(res, { message: 'Bank account deactivated successfully', data });
});

// ── Employment records ───────────────────────────────────────────────────────

router.get('/employees/:publicId/employment-records', canRead, async (req, res) => {
  const data = await service.listEmploymentRecords(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Employment records retrieved successfully', data });
});

router.post('/employees/:publicId/employment-records', canUpdate, async (req, res) => {
  const input = employmentRecordSchema.parse(req.body);
  const data = await service.createEmploymentRecord(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'employee.employment_record.created',
    entityType: 'employee',
    entityPublicId: req.params.publicId,
    details: { record_public_id: data.public_id, start_date: data.start_date, end_date: data.end_date },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Employment record created successfully', data });
});

router.patch('/employees/:publicId/employment-records/:recordPublicId', canUpdate, async (req, res) => {
  const input = employmentRecordUpdateSchema.parse(req.body);
  const data = await service.updateEmploymentRecord(
    req.auth.session.company_id,
    req.params.publicId,
    req.params.recordPublicId,
    input,
  );
  await writeAudit(req, {
    action: 'employee.employment_record.updated',
    entityType: 'employee',
    entityPublicId: req.params.publicId,
    details: { record_public_id: data.public_id, fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Employment record updated successfully', data });
});

// ── Assignments ──────────────────────────────────────────────────────────────

router.get('/employees/:publicId/assignments', canRead, async (req, res) => {
  const data = await service.listAssignments(req.auth.session.company_id, req.params.publicId);
  return sendSuccess(res, { message: 'Assignments retrieved successfully', data });
});

router.post('/employees/:publicId/assignments', canUpdate, async (req, res) => {
  const input = assignmentSchema.parse(req.body);
  const data = await service.createAssignment(req.auth.session.company_id, req.params.publicId, input);
  await writeAudit(req, {
    action: 'employee.assignment.created',
    entityType: 'employee',
    entityPublicId: req.params.publicId,
    details: {
      record_public_id: data.public_id,
      branch: data.branch,
      department: data.department,
      designation: data.designation,
    },
  });
  return sendSuccess(res, { statusCode: 201, message: 'Assignment created successfully', data });
});

router.patch('/employees/:publicId/assignments/:assignmentPublicId', canUpdate, async (req, res) => {
  const input = assignmentUpdateSchema.parse(req.body);
  const data = await service.updateAssignment(
    req.auth.session.company_id,
    req.params.publicId,
    req.params.assignmentPublicId,
    input,
  );
  await writeAudit(req, {
    action: 'employee.assignment.updated',
    entityType: 'employee',
    entityPublicId: req.params.publicId,
    details: { record_public_id: data.public_id, fields: Object.keys(input) },
  });
  return sendSuccess(res, { message: 'Assignment updated successfully', data });
});

export default router;
