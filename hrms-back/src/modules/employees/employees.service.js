import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import EmployeeModel from './models/EmployeeModel.js';
import EmploymentRecordModel from './models/EmploymentRecordModel.js';
import AssignmentModel from './models/AssignmentModel.js';
import { blindIndex, decryptField, encryptField, getFieldKeyId } from '../../utils/fieldCrypto.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';

export const PROFILE_FIELDS = [
  'first_name',
  'middle_name',
  'last_name',
  'date_of_birth',
  'gender',
  'marital_status',
  'nationality',
];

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

async function getCompanySettings(companyId, db = knex) {
  const row = await db('company_settings').where({ company_id: companyId }).first();
  return parseJson(row?.settings) ?? {};
}

async function nextEmployeeNumber(companyId, db) {
  const settings = await getCompanySettings(companyId, db);
  const prefix = typeof settings.employee_number_prefix === 'string' ? settings.employee_number_prefix : 'KFC-EMP-';
  const padding = Number.isInteger(settings.employee_number_padding) ? settings.employee_number_padding : 6;

  const rows = await db('employees')
    .where('company_id', companyId)
    .where('employee_number', 'like', `${prefix}%`)
    .select('employee_number')
    .forUpdate();

  let max = 0;
  for (const row of rows) {
    const suffix = row.employee_number.slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      const n = Number.parseInt(suffix, 10);
      if (n > max) max = n;
    }
  }
  return `${prefix}${String(max + 1).padStart(padding, '0')}`;
}

function lastFour(value) {
  const compact = String(value).replace(/\s+/g, '');
  return compact.slice(-4).padStart(4, '*');
}

function serializeCurrentAssignment(row) {
  if (!row) return null;
  return {
    public_id: row.public_id,
    branch: row.branch_public_id
      ? { public_id: row.branch_public_id, name: row.branch_name }
      : null,
    department: row.department_public_id
      ? { public_id: row.department_public_id, name: row.department_name }
      : null,
    designation: row.designation_public_id
      ? { public_id: row.designation_public_id, name: row.designation_name }
      : null,
    reports_to: row.reports_to_public_id
      ? {
          public_id: row.reports_to_public_id,
          first_name: row.reports_to_first_name,
          last_name: row.reports_to_last_name,
          full_name: `${row.reports_to_first_name} ${row.reports_to_last_name}`,
        }
      : null,
    is_primary: !!row.is_primary,
    effective_from: row.effective_from,
    effective_to: row.effective_to,
  };
}

function serializeAssignment(row) {
  return {
    public_id: row.public_id,
    employment_record_public_id: row.employment_record_public_id ?? null,
    branch: row.branch_public_id ? { public_id: row.branch_public_id, name: row.branch_name } : null,
    department: row.department_public_id
      ? { public_id: row.department_public_id, name: row.department_name }
      : null,
    designation: row.designation_public_id
      ? { public_id: row.designation_public_id, name: row.designation_name }
      : null,
    grade: row.grade_public_id ? { public_id: row.grade_public_id, name: row.grade_name } : null,
    reports_to: row.reports_to_public_id
      ? {
          public_id: row.reports_to_public_id,
          first_name: row.reports_to_first_name,
          last_name: row.reports_to_last_name,
          full_name: `${row.reports_to_first_name} ${row.reports_to_last_name}`,
        }
      : null,
    is_primary: !!row.is_primary,
    effective_from: row.effective_from,
    effective_to: row.effective_to,
    assignment_status: row.assignment_status,
    change_reason: row.change_reason,
    created_at: row.created_at,
  };
}

function serializeEmployment(row) {
  return {
    public_id: row.public_id,
    employment_type: row.employment_type_public_id
      ? {
          public_id: row.employment_type_public_id,
          name: row.employment_type_name,
          code: row.employment_type_code,
        }
      : null,
    start_date: row.start_date,
    end_date: row.end_date,
    probation_start_date: row.probation_start_date,
    probation_end_date: row.probation_end_date,
    confirmation_date: row.confirmation_date,
    contract_reference: row.contract_reference,
    employment_status: row.employment_status,
    created_at: row.created_at,
  };
}

function serializeEmployeeSummary(employee, assignment, employment) {
  return {
    public_id: employee.public_id,
    employee_number: employee.employee_number,
    first_name: employee.first_name,
    middle_name: employee.middle_name,
    last_name: employee.last_name,
    full_name: `${employee.first_name} ${employee.last_name}`,
    date_of_birth: employee.date_of_birth,
    gender: employee.gender,
    nationality: employee.nationality,
    is_active: !!employee.is_active,
    current_assignment: serializeCurrentAssignment(assignment),
    current_employment: employment
      ? {
          public_id: employment.public_id,
          employment_status: employment.employment_status,
          start_date: employment.start_date,
          end_date: employment.end_date,
        }
      : null,
    created_at: employee.created_at,
  };
}

// ── Employees ────────────────────────────────────────────────────────────────

export async function listEmployees(
  companyId,
  { page, pageSize, search, branch_public_id, department_public_id, designation_public_id, status },
) {
  const branch = branch_public_id ? await resolveReference(companyId, 'branches', branch_public_id, false) : null;
  const department = department_public_id
    ? await resolveReference(companyId, 'departments', department_public_id, false)
    : null;
  const designation = designation_public_id
    ? await resolveReference(companyId, 'designations', designation_public_id, false)
    : null;

  const result = await EmployeeModel.listDirectory(companyId, {
    page,
    pageSize,
    search,
    branchId: branch?.id,
    departmentId: department?.id,
    designationId: designation?.id,
    status,
  });

  const ids = result.data.map((row) => row.id);
  const [assignments, employments] = await Promise.all([
    EmployeeModel.getCurrentAssignmentsForEmployees(companyId, ids),
    EmployeeModel.getCurrentEmploymentForEmployees(companyId, ids),
  ]);
  const assignmentByEmployee = new Map(assignments.map((row) => [row.employee_id, row]));
  const employmentByEmployee = new Map(employments.map((row) => [row.employee_id, row]));

  return {
    data: result.data.map((employee) =>
      serializeEmployeeSummary(
        employee,
        assignmentByEmployee.get(employee.id),
        employmentByEmployee.get(employee.id),
      ),
    ),
    pagination: result.pagination,
  };
}

async function requireEmployee(companyId, publicId, db = knex) {
  const employee = await EmployeeModel.findByPublicId(companyId, publicId, db);
  if (!employee) throw new NotFoundError('Employee not found');
  return employee;
}

export async function getEmployeeProfile(companyId, publicId, { canReadSensitive = false } = {}) {
  const employee = await requireEmployee(companyId, publicId);

  const [
    contacts,
    addresses,
    emergencyContacts,
    dependants,
    qualifications,
    experiences,
    bankAccounts,
    employmentRecords,
    assignments,
    linkedUser,
    currentAssignments,
    currentEmployments,
  ] = await Promise.all([
    knex('employee_contacts')
      .where({ company_id: companyId, employee_id: employee.id, is_active: true })
      .select('public_id', 'contact_type', 'value', 'is_primary', 'created_at'),
    knex('employee_addresses')
      .where({ company_id: companyId, employee_id: employee.id, is_active: true })
      .select(
        'public_id',
        'address_type',
        'address_line1',
        'address_line2',
        'city',
        'state',
        'postal_code',
        'country',
        'created_at',
      ),
    knex('emergency_contacts')
      .where({ company_id: companyId, employee_id: employee.id, is_active: true })
      .select('public_id', 'full_name', 'relationship', 'phone', 'email', 'created_at'),
    knex('employee_dependants')
      .where({ company_id: companyId, employee_id: employee.id, is_active: true })
      .select('public_id', 'full_name', 'relationship', 'date_of_birth', 'gender', 'created_at'),
    knex('employee_qualifications')
      .where({ company_id: companyId, employee_id: employee.id, is_active: true })
      .select('public_id', 'qualification_type', 'institution', 'year_of_completion', 'certificate_reference', 'created_at'),
    knex('employee_experiences')
      .where({ company_id: companyId, employee_id: employee.id, is_active: true })
      .select('public_id', 'company_name', 'job_title', 'start_date', 'end_date', 'responsibilities', 'created_at'),
    knex('employee_bank_accounts')
      .where({ company_id: companyId, employee_id: employee.id, is_active: true })
      .orderBy('is_primary', 'desc'),
    EmploymentRecordModel.listByEmployee(companyId, employee.id),
    AssignmentModel.listByEmployee(companyId, employee.id),
    EmployeeModel.getLinkedUserAccount(companyId, employee.id),
    EmployeeModel.getCurrentAssignmentsForEmployees(companyId, [employee.id]),
    EmployeeModel.getCurrentEmploymentForEmployees(companyId, [employee.id]),
  ]);

  let nationalId = null;
  if (employee.national_id_encrypted && canReadSensitive) {
    nationalId = decryptField(employee.national_id_encrypted);
  }

  const serializedBankAccounts = bankAccounts.map((row) => {
    let accountNumber = null;
    if (canReadSensitive && row.account_number_encrypted) {
      accountNumber = decryptField(row.account_number_encrypted);
    }
    return {
      public_id: row.public_id,
      bank_name: row.bank_name,
      branch_name: row.branch_name,
      account_name: row.account_name,
      is_primary: !!row.is_primary,
      account_number_last4: row.account_number_last4,
      account_number_masked: `****${row.account_number_last4}`,
      account_number: accountNumber,
      created_at: row.created_at,
    };
  });

  return {
    public_id: employee.public_id,
    employee_number: employee.employee_number,
    first_name: employee.first_name,
    middle_name: employee.middle_name,
    last_name: employee.last_name,
    full_name: `${employee.first_name} ${employee.last_name}`,
    date_of_birth: employee.date_of_birth,
    gender: employee.gender,
    marital_status: employee.marital_status,
    nationality: employee.nationality,
    national_id: nationalId,
    national_id_recorded: !!employee.national_id_encrypted,
    is_active: !!employee.is_active,
    created_at: employee.created_at,
    updated_at: employee.updated_at,
    current_employment: currentEmployments[0] ? serializeEmployment(currentEmployments[0]) : null,
    current_assignment: serializeCurrentAssignment(currentAssignments[0]),
    contacts: contacts.map((row) => ({
      public_id: row.public_id,
      contact_type: row.contact_type,
      value: row.value,
      is_primary: !!row.is_primary,
      created_at: row.created_at,
    })),
    addresses,
    emergency_contacts: emergencyContacts,
    dependants,
    qualifications,
    experiences,
    bank_accounts: serializedBankAccounts,
    employment_records: employmentRecords.map(serializeEmployment),
    assignments: assignments.map(serializeAssignment),
    linked_user: linkedUser
      ? {
          public_id: linkedUser.user_public_id,
          email: linkedUser.email,
          first_name: linkedUser.first_name,
          last_name: linkedUser.last_name,
          is_active: !!linkedUser.is_active,
        }
      : null,
  };
}

export async function createEmployee(companyId, data, { canReadSensitive = false } = {}) {
  const explicitNumber = data.employee_number ? data.employee_number.trim() : null;

  if (explicitNumber) {
    const existing = await EmployeeModel.findByEmployeeNumber(companyId, explicitNumber);
    if (existing) throw new ConflictError('Employee number already exists', [
      { field: 'employee_number', message: 'Employee number already exists' },
    ]);
  }

  let nationalIdFields = {};
  if (data.national_id) {
    const blind = blindIndex('national_id', data.national_id);
    const existing = await EmployeeModel.findByNationalIdBlindIndex(companyId, blind);
    if (existing) {
      throw new ConflictError('National ID already exists', [
        { field: 'national_id', message: 'National ID already exists' },
      ]);
    }
    nationalIdFields = {
      national_id_encrypted: encryptField(data.national_id),
      national_id_key_id: getFieldKeyId(),
      national_id_blind_index: blind,
    };
  }

  const payload = {
    first_name: data.first_name,
    middle_name: data.middle_name || null,
    last_name: data.last_name,
    date_of_birth: data.date_of_birth || null,
    gender: data.gender || null,
    marital_status: data.marital_status || null,
    nationality: data.nationality || null,
    ...nationalIdFields,
  };

  const maxAttempts = explicitNumber ? 1 : 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const created = await knex.transaction(async (trx) => {
        // Lock the company row to serialise employee number generation per company.
        await trx('companies').where({ id: companyId }).forUpdate().first('id');
        const employeeNumber = explicitNumber || (await nextEmployeeNumber(companyId, trx));
        return EmployeeModel.create(companyId, { ...payload, employee_number: employeeNumber }, trx);
      });
      return getEmployeeProfile(companyId, created.public_id, { canReadSensitive });
    } catch (err) {
      if (isDuplicateError(err)) {
        if (err.message?.includes('national_id') || err.sqlMessage?.includes('national_id')) {
          throw new ConflictError('National ID already exists', [
            { field: 'national_id', message: 'National ID already exists' },
          ]);
        }
        if (explicitNumber || attempt === maxAttempts) {
          throw new ConflictError('Employee number already exists', [
            { field: 'employee_number', message: 'Employee number already exists' },
          ]);
        }
        // Retry with a new generated number.
        continue;
      }
      throw err;
    }
  }
  throw new ConflictError('Employee number already exists');
}

export async function updateEmployee(companyId, publicId, data, { canReadSensitive = false } = {}) {
  const employee = await requireEmployee(companyId, publicId);
  const payload = {};

  for (const field of PROFILE_FIELDS) {
    if (data[field] !== undefined) payload[field] = data[field];
  }

  if (data.national_id !== undefined) {
    if (data.national_id === null || data.national_id === '') {
      payload.national_id_encrypted = null;
      payload.national_id_key_id = null;
      payload.national_id_blind_index = null;
    } else {
      const blind = blindIndex('national_id', data.national_id);
      const existing = await EmployeeModel.findByNationalIdBlindIndex(companyId, blind);
      if (existing && existing.id !== employee.id) {
        throw new ConflictError('National ID already exists', [
          { field: 'national_id', message: 'National ID already exists' },
        ]);
      }
      payload.national_id_encrypted = encryptField(data.national_id);
      payload.national_id_key_id = getFieldKeyId();
      payload.national_id_blind_index = blind;
    }
  }

  if (Object.keys(payload).length === 0) {
    return getEmployeeProfile(companyId, publicId, { canReadSensitive });
  }

  try {
    await EmployeeModel.update(companyId, publicId, payload);
  } catch (err) {
    if (isDuplicateError(err)) {
      throw new ConflictError('National ID already exists', [
        { field: 'national_id', message: 'National ID already exists' },
      ]);
    }
    throw err;
  }

  return getEmployeeProfile(companyId, publicId, { canReadSensitive });
}

export async function deactivateEmployee(companyId, publicId) {
  const employee = await requireEmployee(companyId, publicId);
  await EmployeeModel.setActive(companyId, publicId, false);
  return { public_id: employee.public_id, is_active: false };
}

// ── Linked user account ──────────────────────────────────────────────────────

export async function linkEmployeeUser(companyId, publicId, userPublicId) {
  const employee = await requireEmployee(companyId, publicId);
  const user = await knex('users').where({ public_id: userPublicId, is_active: true }).first();
  if (!user) throw new BadRequestError('User not found');
  const membership = await knex('company_memberships')
    .where({ company_id: companyId, user_id: user.id, is_active: true })
    .first();
  if (!membership) throw new BadRequestError('User is not an active member of the active company');

  const existingLink = await EmployeeModel.getLinkedUserAccount(companyId, employee.id);
  if (existingLink) throw new ConflictError('Employee is already linked to a user account');
  const existingEmployee = await EmployeeModel.findByLinkedUser(companyId, user.id);
  if (existingEmployee) throw new ConflictError('User account is already linked to another employee');

  await EmployeeModel.linkToUserAccount(companyId, employee.id, user.id);
  return getEmployeeProfile(companyId, publicId);
}

export async function unlinkEmployeeUser(companyId, publicId) {
  const employee = await requireEmployee(companyId, publicId);
  await EmployeeModel.unlinkUserAccount(companyId, employee.id);
  return { public_id: employee.public_id, linked_user: null };
}

// ── Sub-resources: contacts, addresses, emergency contacts, dependants, ─────
// ── qualifications, experiences                                            ──

const SUB_RESOURCES = {
  contacts: {
    table: 'employee_contacts',
    columns: ['contact_type', 'value', 'is_primary'],
    serialize: (row) => ({
      public_id: row.public_id,
      contact_type: row.contact_type,
      value: row.value,
      is_primary: !!row.is_primary,
      created_at: row.created_at,
    }),
  },
  addresses: {
    table: 'employee_addresses',
    columns: ['address_type', 'address_line1', 'address_line2', 'city', 'state', 'postal_code', 'country'],
    serialize: (row) => ({
      public_id: row.public_id,
      address_type: row.address_type,
      address_line1: row.address_line1,
      address_line2: row.address_line2,
      city: row.city,
      state: row.state,
      postal_code: row.postal_code,
      country: row.country,
      created_at: row.created_at,
    }),
  },
  'emergency-contacts': {
    table: 'emergency_contacts',
    columns: ['full_name', 'relationship', 'phone', 'email'],
    serialize: (row) => ({
      public_id: row.public_id,
      full_name: row.full_name,
      relationship: row.relationship,
      phone: row.phone,
      email: row.email,
      created_at: row.created_at,
    }),
  },
  dependants: {
    table: 'employee_dependants',
    columns: ['full_name', 'relationship', 'date_of_birth', 'gender'],
    serialize: (row) => ({
      public_id: row.public_id,
      full_name: row.full_name,
      relationship: row.relationship,
      date_of_birth: row.date_of_birth,
      gender: row.gender,
      created_at: row.created_at,
    }),
  },
  qualifications: {
    table: 'employee_qualifications',
    columns: ['qualification_type', 'institution', 'year_of_completion', 'certificate_reference'],
    serialize: (row) => ({
      public_id: row.public_id,
      qualification_type: row.qualification_type,
      institution: row.institution,
      year_of_completion: row.year_of_completion,
      certificate_reference: row.certificate_reference,
      created_at: row.created_at,
    }),
  },
  experiences: {
    table: 'employee_experiences',
    columns: ['company_name', 'job_title', 'start_date', 'end_date', 'responsibilities'],
    serialize: (row) => ({
      public_id: row.public_id,
      company_name: row.company_name,
      job_title: row.job_title,
      start_date: row.start_date,
      end_date: row.end_date,
      responsibilities: row.responsibilities,
      created_at: row.created_at,
    }),
  },
};

function subResourceConfig(kind) {
  const config = SUB_RESOURCES[kind];
  if (!config) throw new BadRequestError('Unknown employee sub-resource');
  return config;
}

export async function listSubResource(companyId, employeePublicId, kind) {
  const config = subResourceConfig(kind);
  const employee = await requireEmployee(companyId, employeePublicId);
  const rows = await knex(config.table)
    .where({ company_id: companyId, employee_id: employee.id, is_active: true })
    .orderBy('created_at', 'asc');
  return rows.map(config.serialize);
}

export async function createSubResource(companyId, employeePublicId, kind, data) {
  const config = subResourceConfig(kind);
  const employee = await requireEmployee(companyId, employeePublicId);
  const payload = { public_id: crypto.randomUUID(), company_id: companyId, employee_id: employee.id };
  for (const column of config.columns) {
    if (data[column] !== undefined) payload[column] = data[column];
  }
  const [id] = await knex(config.table).insert(payload);
  const row = await knex(config.table).where({ company_id: companyId, id }).first();
  return config.serialize(row);
}

export async function updateSubResource(companyId, employeePublicId, kind, itemPublicId, data) {
  const config = subResourceConfig(kind);
  const employee = await requireEmployee(companyId, employeePublicId);
  const existing = await knex(config.table)
    .where({ company_id: companyId, employee_id: employee.id, public_id: itemPublicId, is_active: true })
    .first();
  if (!existing) throw new NotFoundError('Record not found');

  const payload = {};
  for (const column of config.columns) {
    if (data[column] !== undefined) payload[column] = data[column];
  }
  if (Object.keys(payload).length > 0) {
    await knex(config.table)
      .where({ company_id: companyId, id: existing.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }
  const row = await knex(config.table).where({ company_id: companyId, id: existing.id }).first();
  return config.serialize(row);
}

export async function deleteSubResource(companyId, employeePublicId, kind, itemPublicId) {
  const config = subResourceConfig(kind);
  const employee = await requireEmployee(companyId, employeePublicId);
  const existing = await knex(config.table)
    .where({ company_id: companyId, employee_id: employee.id, public_id: itemPublicId })
    .first();
  if (!existing) throw new NotFoundError('Record not found');

  if (kind === 'contacts') {
    await knex(config.table).where({ company_id: companyId, id: existing.id }).del();
  } else {
    await knex(config.table)
      .where({ company_id: companyId, id: existing.id })
      .update({ is_active: false, updated_at: knex.fn.now() });
  }
  return { public_id: itemPublicId, removed: true };
}

// ── Bank accounts (encrypted account numbers) ───────────────────────────────

function serializeBankAccount(row, canReadSensitive) {
  let accountNumber = null;
  if (canReadSensitive && row.account_number_encrypted) {
    accountNumber = decryptField(row.account_number_encrypted);
  }
  return {
    public_id: row.public_id,
    bank_name: row.bank_name,
    branch_name: row.branch_name,
    account_name: row.account_name,
    is_primary: !!row.is_primary,
    account_number_last4: row.account_number_last4,
    account_number_masked: `****${row.account_number_last4}`,
    account_number: accountNumber,
    created_at: row.created_at,
  };
}

export async function listBankAccounts(companyId, employeePublicId, { canReadSensitive = false } = {}) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const rows = await knex('employee_bank_accounts')
    .where({ company_id: companyId, employee_id: employee.id, is_active: true })
    .orderBy('is_primary', 'desc');
  return rows.map((row) => serializeBankAccount(row, canReadSensitive));
}

async function encryptBankNumber(companyId, value, excludeId = null, db = knex) {
  const blind = blindIndex('bank_account_number', value);
  let query = db('employee_bank_accounts').where({
    company_id: companyId,
    account_number_blind_index: blind,
    is_active: true,
  });
  if (excludeId) query = query.whereNot('id', excludeId);
  const existing = await query.first();
  if (existing) {
    throw new ConflictError('Bank account number already exists', [
      { field: 'account_number', message: 'Bank account number already exists' },
    ]);
  }
  return {
    account_number_encrypted: encryptField(value),
    account_number_key_id: getFieldKeyId(),
    account_number_blind_index: blind,
    account_number_last4: lastFour(value),
  };
}

export async function createBankAccount(companyId, employeePublicId, data, { canReadSensitive = false } = {}) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const encrypted = await encryptBankNumber(companyId, data.account_number);

  const [id] = await knex('employee_bank_accounts').insert({
    public_id: crypto.randomUUID(),
    company_id: companyId,
    employee_id: employee.id,
    bank_name: data.bank_name,
    branch_name: data.branch_name || null,
    account_name: data.account_name,
    is_primary: data.is_primary ?? false,
    ...encrypted,
    is_active: true,
  });
  const row = await knex('employee_bank_accounts').where({ company_id: companyId, id }).first();
  return serializeBankAccount(row, canReadSensitive);
}

export async function updateBankAccount(
  companyId,
  employeePublicId,
  accountPublicId,
  data,
  { canReadSensitive = false } = {},
) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const existing = await knex('employee_bank_accounts')
    .where({ company_id: companyId, employee_id: employee.id, public_id: accountPublicId, is_active: true })
    .first();
  if (!existing) throw new NotFoundError('Bank account not found');

  const payload = {};
  if (data.bank_name !== undefined) payload.bank_name = data.bank_name;
  if (data.branch_name !== undefined) payload.branch_name = data.branch_name;
  if (data.account_name !== undefined) payload.account_name = data.account_name;
  if (data.is_primary !== undefined) payload.is_primary = data.is_primary;
  if (data.account_number !== undefined) {
    Object.assign(payload, await encryptBankNumber(companyId, data.account_number, existing.id));
  }

  if (Object.keys(payload).length > 0) {
    await knex('employee_bank_accounts')
      .where({ company_id: companyId, id: existing.id })
      .update({ ...payload, updated_at: knex.fn.now() });
  }
  const row = await knex('employee_bank_accounts').where({ company_id: companyId, id: existing.id }).first();
  return serializeBankAccount(row, canReadSensitive);
}

export async function deactivateBankAccount(companyId, employeePublicId, accountPublicId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const existing = await knex('employee_bank_accounts')
    .where({ company_id: companyId, employee_id: employee.id, public_id: accountPublicId, is_active: true })
    .first();
  if (!existing) throw new NotFoundError('Bank account not found');

  await knex('employee_bank_accounts')
    .where({ company_id: companyId, id: existing.id })
    .update({ is_active: false, updated_at: knex.fn.now() });
  return { public_id: accountPublicId, is_active: false };
}

// ── Reference lookup ─────────────────────────────────────────────────────────

export async function resolveReference(companyId, table, publicId, required = true, db = knex) {
  if (publicId === null || publicId === undefined) {
    if (required) throw new BadRequestError(`Missing reference for ${table}`);
    return null;
  }
  const row = await db(table).where({ company_id: companyId, public_id: publicId }).first();
  if (!row || !row.is_active) {
    if (required) throw new BadRequestError('Referenced record not found in the active company');
    return null;
  }
  return row;
}

// ── Employment records ───────────────────────────────────────────────────────

export async function listEmploymentRecords(companyId, employeePublicId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const rows = await EmploymentRecordModel.listByEmployee(companyId, employee.id);
  return rows.map(serializeEmployment);
}

export async function createEmploymentRecord(companyId, employeePublicId, data) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const employmentType = await resolveReference(companyId, 'employment_types', data.employment_type_public_id, true);

  if (data.end_date && data.end_date < data.start_date) {
    throw new BadRequestError('End date must be on or after start date');
  }
  if (data.probation_end_date && data.probation_start_date && data.probation_end_date < data.probation_start_date) {
    throw new BadRequestError('Probation end date must be on or after probation start date');
  }

  const created = await knex.transaction(async (trx) => {
    await trx('employees').where({ company_id: companyId, id: employee.id }).forUpdate().first('id');
    const overlap = await EmploymentRecordModel.findOverlap(
      companyId,
      employee.id,
      data.start_date,
      data.end_date,
      null,
      trx,
    );
    if (overlap) {
      throw new ConflictError('Employment dates overlap an existing employment record');
    }
    return EmploymentRecordModel.create(
      companyId,
      employee.id,
      {
        employment_type_id: employmentType.id,
        start_date: data.start_date,
        end_date: data.end_date || null,
        probation_start_date: data.probation_start_date || null,
        probation_end_date: data.probation_end_date || null,
        confirmation_date: data.confirmation_date || null,
        contract_reference: data.contract_reference || null,
        employment_status: data.employment_status || 'active',
      },
      trx,
    );
  });

  const rows = await EmploymentRecordModel.listByEmployee(companyId, employee.id);
  return serializeEmployment(rows.find((row) => row.public_id === created.public_id));
}

export async function updateEmploymentRecord(companyId, employeePublicId, recordPublicId, data) {
  const employee = await requireEmployee(companyId, employeePublicId);

  await knex.transaction(async (trx) => {
    await trx('employees').where({ company_id: companyId, id: employee.id }).forUpdate().first('id');
    const existing = await EmploymentRecordModel.findByPublicId(companyId, employee.id, recordPublicId, trx);
    if (!existing) throw new NotFoundError('Employment record not found');

    const startDate = data.start_date ?? existing.start_date;
    const endDate = data.end_date !== undefined ? data.end_date : existing.end_date;
    if (endDate && endDate < startDate) {
      throw new BadRequestError('End date must be on or after start date');
    }

    const payload = {};
    if (data.employment_type_public_id !== undefined) {
      const employmentType = await resolveReference(
        companyId,
        'employment_types',
        data.employment_type_public_id,
        true,
        trx,
      );
      payload.employment_type_id = employmentType.id;
    }
    if (data.start_date !== undefined) payload.start_date = data.start_date;
    if (data.end_date !== undefined) payload.end_date = data.end_date;
    if (data.probation_start_date !== undefined) payload.probation_start_date = data.probation_start_date;
    if (data.probation_end_date !== undefined) payload.probation_end_date = data.probation_end_date;
    if (data.confirmation_date !== undefined) payload.confirmation_date = data.confirmation_date;
    if (data.contract_reference !== undefined) payload.contract_reference = data.contract_reference;
    if (data.employment_status !== undefined) payload.employment_status = data.employment_status;

    if (data.start_date !== undefined || data.end_date !== undefined) {
      const overlap = await EmploymentRecordModel.findOverlap(
        companyId,
        employee.id,
        startDate,
        endDate,
        existing.id,
        trx,
      );
      if (overlap) throw new ConflictError('Employment dates overlap an existing employment record');
    }

    await EmploymentRecordModel.update(companyId, recordPublicId, payload, trx);
  });

  const rows = await EmploymentRecordModel.listByEmployee(companyId, employee.id);
  return serializeEmployment(rows.find((row) => row.public_id === recordPublicId));
}

// ── Assignments ──────────────────────────────────────────────────────────────

export async function listAssignments(companyId, employeePublicId) {
  const employee = await requireEmployee(companyId, employeePublicId);
  const rows = await AssignmentModel.listByEmployee(companyId, employee.id);
  return rows.map(serializeAssignment);
}

async function wouldCreateReportingLoop(companyId, employeeId, managerEmployeeId, db) {
  let currentId = managerEmployeeId;
  const seen = new Set();
  for (let depth = 0; depth < 50; depth += 1) {
    if (currentId === employeeId) return true;
    if (currentId === null || currentId === undefined || seen.has(currentId)) return false;
    seen.add(currentId);
    // eslint-disable-next-line no-await-in-loop
    const assignment = await AssignmentModel.findCurrentPrimaryForUpdate(companyId, currentId, db);
    currentId = assignment?.reports_to_employee_id ?? null;
  }
  return true;
}

async function resolveAssignmentFields(companyId, data, db) {
  const payload = {};
  for (const [field, table] of [
    ['branch_public_id', 'branches'],
    ['department_public_id', 'departments'],
    ['designation_public_id', 'designations'],
    ['grade_public_id', 'grades'],
  ]) {
    if (data[field] !== undefined) {
      const row = await resolveReference(companyId, table, data[field], false, db);
      payload[table === 'branches' ? 'branch_id' : table === 'departments' ? 'department_id' : table === 'designations' ? 'designation_id' : 'grade_id'] = row?.id ?? null;
    }
  }
  if (data.reports_to_employee_public_id !== undefined) {
    const manager = await resolveReference(companyId, 'employees', data.reports_to_employee_public_id, false, db);
    payload.reports_to_employee_id = manager?.id ?? null;
  }
  return payload;
}

export async function createAssignment(companyId, employeePublicId, data) {
  const employee = await requireEmployee(companyId, employeePublicId);

  if (data.effective_to && data.effective_to < data.effective_from) {
    throw new BadRequestError('Effective end date must be on or after effective start date');
  }

  const created = await knex.transaction(async (trx) => {
    await trx('employees').where({ company_id: companyId, id: employee.id }).forUpdate().first('id');
    const record = await EmploymentRecordModel.findByPublicId(
      companyId,
      employee.id,
      data.employment_record_public_id,
      trx,
    );
    if (!record) throw new BadRequestError('Employment record not found for this employee');

    // Lock the parent employment record first (SDS Section 10.3).
    await trx('employment_records').where({ company_id: companyId, id: record.id }).forUpdate().first('id');

    if (data.effective_from < record.start_date || (record.end_date && (!data.effective_to || data.effective_to > record.end_date))) {
      throw new BadRequestError('Assignment dates must fall within the employment record dates');
    }

    const isPrimary = data.is_primary !== undefined ? data.is_primary : true;
    if (isPrimary) {
      const overlap = await AssignmentModel.findOverlappingPrimary(
        companyId,
        record.id,
        data.effective_from,
        data.effective_to || null,
        null,
        trx,
      );
      if (overlap) throw new ConflictError('Primary assignment dates overlap another assignment');
    }

    const fields = await resolveAssignmentFields(companyId, data, trx);
    if (fields.reports_to_employee_id === employee.id) {
      throw new BadRequestError('An employee cannot report to themselves');
    }
    if (fields.reports_to_employee_id) {
      const looping = await wouldCreateReportingLoop(companyId, employee.id, fields.reports_to_employee_id, trx);
      if (looping) throw new BadRequestError('Reporting line would create a loop');
    }

    return AssignmentModel.create(
      companyId,
      employee.id,
      {
        ...fields,
        employment_record_id: record.id,
        is_primary: isPrimary,
        effective_from: data.effective_from,
        effective_to: data.effective_to || null,
        assignment_status: data.assignment_status || 'active',
        change_reason: data.change_reason || null,
      },
      trx,
    );
  });

  const rows = await AssignmentModel.listByEmployee(companyId, employee.id);
  return serializeAssignment(rows.find((row) => row.public_id === created.public_id));
}

export async function updateAssignment(companyId, employeePublicId, assignmentPublicId, data) {
  const employee = await requireEmployee(companyId, employeePublicId);

  await knex.transaction(async (trx) => {
    await trx('employees').where({ company_id: companyId, id: employee.id }).forUpdate().first('id');
    const existing = await AssignmentModel.findByPublicId(companyId, employee.id, assignmentPublicId, trx);
    if (!existing) throw new NotFoundError('Assignment not found');

    const record = await EmploymentRecordModel.findById(companyId, existing.employment_record_id, trx);
    if (record) {
      await trx('employment_records').where({ company_id: companyId, id: record.id }).forUpdate().first('id');
    }

    const effectiveFrom = data.effective_from ?? existing.effective_from;
    const effectiveTo = data.effective_to !== undefined ? data.effective_to : existing.effective_to;
    if (effectiveTo && effectiveTo < effectiveFrom) {
      throw new BadRequestError('Effective end date must be on or after effective start date');
    }
    if (record && (effectiveFrom < record.start_date || (record.end_date && (!effectiveTo || effectiveTo > record.end_date)))) {
      throw new BadRequestError('Assignment dates must fall within the employment record dates');
    }

    const payload = { effective_from: effectiveFrom, effective_to: effectiveTo };
    if (data.is_primary !== undefined) payload.is_primary = data.is_primary;
    if (data.assignment_status !== undefined) payload.assignment_status = data.assignment_status;
    if (data.change_reason !== undefined) payload.change_reason = data.change_reason;

    const isPrimary = data.is_primary !== undefined ? data.is_primary : !!existing.is_primary;
    if (isPrimary) {
      const overlap = await AssignmentModel.findOverlappingPrimary(
        companyId,
        existing.employment_record_id,
        effectiveFrom,
        effectiveTo,
        existing.id,
        trx,
      );
      if (overlap) throw new ConflictError('Primary assignment dates overlap another assignment');
    }

    const fields = await resolveAssignmentFields(companyId, data, trx);
    if (fields.reports_to_employee_id === employee.id) {
      throw new BadRequestError('An employee cannot report to themselves');
    }
    if (fields.reports_to_employee_id) {
      const looping = await wouldCreateReportingLoop(companyId, employee.id, fields.reports_to_employee_id, trx);
      if (looping) throw new BadRequestError('Reporting line would create a loop');
    }
    Object.assign(payload, fields);

    try {
      await AssignmentModel.update(companyId, assignmentPublicId, payload, trx);
    } catch (err) {
      if (isDuplicateError(err)) {
        throw new ConflictError('Only one open primary assignment is allowed per employment record');
      }
      throw err;
    }
  });

  const rows = await AssignmentModel.listByEmployee(companyId, employee.id);
  return serializeAssignment(rows.find((row) => row.public_id === assignmentPublicId));
}

// Export helpers used by other modules.
export { serializeEmployment, serializeAssignment, serializeEmployeeSummary, requireEmployee };
