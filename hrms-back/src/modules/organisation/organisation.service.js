import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import CompanyModel from './models/CompanyModel.js';
import BranchModel from './models/BranchModel.js';
import DepartmentModel from './models/DepartmentModel.js';
import DesignationModel from './models/DesignationModel.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';

function isDuplicateError(err) {
  return err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062;
}

function parseJson(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function serializeBranch(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    location: row.location,
    is_active: !!row.is_active,
    created_at: row.created_at,
  };
}

export function serializeDepartment(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    branch: row.branch_public_id
      ? { public_id: row.branch_public_id, name: row.branch_name ?? null }
      : null,
    is_active: !!row.is_active,
    created_at: row.created_at,
  };
}

export function serializeDesignation(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    is_active: !!row.is_active,
    created_at: row.created_at,
  };
}

// ── Company ──────────────────────────────────────────────────────────────────

export async function getCurrentCompany(companyId) {
  const company = await CompanyModel.findById(companyId);
  if (!company) throw new NotFoundError('Company not found');

  const settingsRow = await knex('company_settings').where({ company_id: companyId }).first();

  return {
    public_id: company.public_id,
    name: company.name,
    code: company.code,
    registration_info: company.registration_info,
    address: company.address,
    contact_details: parseJson(company.contact_details),
    currency: company.currency,
    timezone: company.timezone,
    settings: parseJson(settingsRow?.settings) ?? {},
  };
}

export async function updateCurrentCompany(companyId, data) {
  const company = await CompanyModel.findById(companyId);
  if (!company) throw new NotFoundError('Company not found');

  await CompanyModel.update(company.public_id, data);
  return getCurrentCompany(companyId);
}

// ── Branches ─────────────────────────────────────────────────────────────────

export async function listBranches(companyId, { page, pageSize, search }) {
  const result = await BranchModel.listByCompany(companyId, { page, pageSize, search });
  return {
    data: result.data.map((row) => ({
      public_id: row.public_id,
      name: row.name,
      code: row.code,
      location: row.location,
      created_at: row.created_at,
    })),
    pagination: result.pagination,
  };
}

export async function getBranch(companyId, publicId) {
  const branch = await BranchModel.findByPublicId(companyId, publicId);
  if (!branch) throw new NotFoundError('Branch not found');
  return serializeBranch(branch);
}

export async function createBranch(companyId, data) {
  try {
    const created = await BranchModel.create(companyId, data);
    const row = await BranchModel.getByPublicId(companyId, created.public_id);
    return serializeBranch(row);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Branch code already exists');
    throw err;
  }
}

export async function updateBranch(companyId, publicId, data) {
  const existing = await BranchModel.findByPublicId(companyId, publicId);
  if (!existing) throw new NotFoundError('Branch not found');

  try {
    await BranchModel.update(companyId, publicId, data);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Branch code already exists');
    throw err;
  }
  const row = await BranchModel.getByPublicId(companyId, publicId);
  return serializeBranch(row);
}

export async function deactivateBranch(companyId, publicId) {
  const existing = await BranchModel.findByPublicId(companyId, publicId);
  if (!existing) throw new NotFoundError('Branch not found');

  await BranchModel.update(companyId, publicId, { is_active: false });
  const row = await BranchModel.getByPublicId(companyId, publicId);
  return serializeBranch(row);
}

// ── Departments ──────────────────────────────────────────────────────────────

async function resolveBranchId(companyId, branchPublicId) {
  if (branchPublicId === null || branchPublicId === undefined) return null;
  const branch = await BranchModel.findByPublicId(companyId, branchPublicId);
  if (!branch) throw new BadRequestError('Branch not found in the active company');
  return branch.id;
}

export async function listDepartments(companyId, { page, pageSize, search, branch_public_id: branchPublicId }) {
  let branchId;
  if (branchPublicId) {
    const branch = await BranchModel.findByPublicId(companyId, branchPublicId);
    if (!branch) throw new BadRequestError('Branch not found in the active company');
    branchId = branch.id;
  }

  const result = await DepartmentModel.listByCompany(companyId, {
    page,
    pageSize,
    search,
    branchId,
  });

  return {
    data: result.data.map((row) => ({
      public_id: row.public_id,
      name: row.name,
      code: row.code,
      branch: row.branch_public_id
        ? { public_id: row.branch_public_id, name: row.branch_name }
        : null,
      created_at: row.created_at,
    })),
    pagination: result.pagination,
  };
}

export async function getDepartment(companyId, publicId) {
  const row = await DepartmentModel.getByPublicId(companyId, publicId);
  if (!row || !row.is_active) throw new NotFoundError('Department not found');
  return serializeDepartment(row);
}

export async function createDepartment(companyId, data) {
  const branchId = await resolveBranchId(companyId, data.branch_public_id);

  try {
    const created = await DepartmentModel.create(companyId, {
      name: data.name,
      code: data.code,
      branch_id: branchId,
    });
    const row = await DepartmentModel.getByPublicId(companyId, created.public_id);
    return serializeDepartment(row);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Department code already exists');
    throw err;
  }
}

export async function updateDepartment(companyId, publicId, data) {
  const existing = await DepartmentModel.findByPublicId(companyId, publicId);
  if (!existing) throw new NotFoundError('Department not found');

  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.code !== undefined) payload.code = data.code;
  if (data.branch_public_id !== undefined) {
    payload.branch_id = await resolveBranchId(companyId, data.branch_public_id);
  }

  try {
    await DepartmentModel.update(companyId, publicId, payload);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Department code already exists');
    throw err;
  }
  const row = await DepartmentModel.getByPublicId(companyId, publicId);
  return serializeDepartment(row);
}

export async function deactivateDepartment(companyId, publicId) {
  const existing = await DepartmentModel.findByPublicId(companyId, publicId);
  if (!existing) throw new NotFoundError('Department not found');

  await DepartmentModel.update(companyId, publicId, { is_active: false });
  const row = await DepartmentModel.getByPublicId(companyId, publicId);
  return serializeDepartment(row);
}

// ── Designations ─────────────────────────────────────────────────────────────

export async function listDesignations(companyId, { page, pageSize, search }) {
  const result = await DesignationModel.listByCompany(companyId, { page, pageSize, search });
  return {
    data: result.data.map((row) => ({
      public_id: row.public_id,
      name: row.name,
      code: row.code,
      created_at: row.created_at,
    })),
    pagination: result.pagination,
  };
}

export async function getDesignation(companyId, publicId) {
  const designation = await DesignationModel.findByPublicId(companyId, publicId);
  if (!designation) throw new NotFoundError('Designation not found');
  return serializeDesignation(designation);
}

export async function createDesignation(companyId, data) {
  try {
    const created = await DesignationModel.create(companyId, data);
    const row = await DesignationModel.getByPublicId(companyId, created.public_id);
    return serializeDesignation(row);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Designation code already exists');
    throw err;
  }
}

export async function updateDesignation(companyId, publicId, data) {
  const existing = await DesignationModel.findByPublicId(companyId, publicId);
  if (!existing) throw new NotFoundError('Designation not found');

  try {
    await DesignationModel.update(companyId, publicId, data);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Designation code already exists');
    throw err;
  }
  const row = await DesignationModel.getByPublicId(companyId, publicId);
  return serializeDesignation(row);
}

export async function deactivateDesignation(companyId, publicId) {
  const existing = await DesignationModel.findByPublicId(companyId, publicId);
  if (!existing) throw new NotFoundError('Designation not found');

  await DesignationModel.update(companyId, publicId, { is_active: false });
  const row = await DesignationModel.getByPublicId(companyId, publicId);
  return serializeDesignation(row);
}

// ── Employment types ─────────────────────────────────────────────────────────

function serializeEmploymentType(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    is_active: !!row.is_active,
    created_at: row.created_at,
  };
}

export async function listEmploymentTypes(companyId, { page, pageSize, search }) {
  const base = knex('employment_types').where({ company_id: companyId, is_active: true });
  if (search) {
    base.where(function () {
      this.where('name', 'like', `%${search}%`).orWhere('code', 'like', `%${search}%`);
    });
  }
  const countRow = await base.clone().count('id as total').first();
  const total = Number(countRow.total);
  const rows = await base
    .clone()
    .select('public_id', 'name', 'code', 'created_at')
    .orderBy('name')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    data: rows.map(serializeEmploymentType),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function getEmploymentType(companyId, publicId) {
  const row = await knex('employment_types')
    .where({ company_id: companyId, public_id: publicId, is_active: true })
    .first();
  if (!row) throw new NotFoundError('Employment type not found');
  return serializeEmploymentType(row);
}

export async function createEmploymentType(companyId, data) {
  try {
    const publicId = crypto.randomUUID();
    const [id] = await knex('employment_types').insert({
      public_id: publicId,
      company_id: companyId,
      name: data.name,
      code: data.code,
      is_active: true,
    });
    const row = await knex('employment_types').where({ company_id: companyId, id }).first();
    return serializeEmploymentType(row);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Employment type code already exists');
    throw err;
  }
}

export async function updateEmploymentType(companyId, publicId, data) {
  const existing = await knex('employment_types')
    .where({ company_id: companyId, public_id: publicId, is_active: true })
    .first();
  if (!existing) throw new NotFoundError('Employment type not found');

  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.code !== undefined) payload.code = data.code;
  if (Object.keys(payload).length > 0) {
    try {
      await knex('employment_types')
        .where({ company_id: companyId, id: existing.id })
        .update({ ...payload, updated_at: knex.fn.now() });
    } catch (err) {
      if (isDuplicateError(err)) throw new ConflictError('Employment type code already exists');
      throw err;
    }
  }
  const row = await knex('employment_types').where({ company_id: companyId, id: existing.id }).first();
  return serializeEmploymentType(row);
}

export async function deactivateEmploymentType(companyId, publicId) {
  const existing = await knex('employment_types')
    .where({ company_id: companyId, public_id: publicId, is_active: true })
    .first();
  if (!existing) throw new NotFoundError('Employment type not found');

  await knex('employment_types')
    .where({ company_id: companyId, id: existing.id })
    .update({ is_active: false, updated_at: knex.fn.now() });
  const row = await knex('employment_types').where({ company_id: companyId, id: existing.id }).first();
  return serializeEmploymentType(row);
}
