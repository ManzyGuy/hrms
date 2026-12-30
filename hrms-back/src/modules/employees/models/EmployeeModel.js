import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class EmployeeModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('employees')
      .where({ company_id: companyId, public_id: publicId, is_active: true })
      .first();
  }

  async findById(companyId, id, db = knex) {
    return db('employees')
      .where({ company_id: companyId, id, is_active: true })
      .first();
  }

  async findByEmployeeNumber(companyId, employeeNumber, db = knex) {
    return db('employees')
      .where({ company_id: companyId, employee_number: employeeNumber })
      .first();
  }

  async findByNationalIdBlindIndex(companyId, blindIndex, db = knex) {
    return db('employees')
      .where({ company_id: companyId, national_id_blind_index: blindIndex })
      .first();
  }

  /**
   * Directory listing with filters on the current primary assignment and
   * current employment status.
   */
  async listDirectory(
    companyId,
    { page = 1, pageSize = 25, search, branchId, departmentId, designationId, status } = {},
    db = knex,
  ) {
    let query = db('employees').where({ 'employees.company_id': companyId, 'employees.is_active': true });

    if (search) {
      const like = `%${search}%`;
      query = query.where(function () {
        this.where('employees.first_name', 'like', like)
          .orWhere('employees.middle_name', 'like', like)
          .orWhere('employees.last_name', 'like', like)
          .orWhere('employees.employee_number', 'like', like);
      });
    }

    const addAssignmentFilter = (column, value) => {
      query = query.whereExists(function () {
        this.select(db.raw(1))
          .from('employee_assignments')
          .where('employee_assignments.company_id', companyId)
          .where('employee_assignments.' + column, value)
          .where('employee_assignments.is_primary', true)
          .whereNull('employee_assignments.effective_to')
          .whereRaw('employee_assignments.employee_id = employees.id');
      });
    };

    if (branchId) addAssignmentFilter('branch_id', branchId);
    if (departmentId) addAssignmentFilter('department_id', departmentId);
    if (designationId) addAssignmentFilter('designation_id', designationId);

    if (status) {
      query = query.whereExists(function () {
        this.select(db.raw(1))
          .from('employment_records')
          .where('employment_records.company_id', companyId)
          .where('employment_records.employment_status', status)
          .whereRaw('employment_records.employee_id = employees.id');
      });
    }

    const countResult = await query.clone().count('employees.id as total').first();
    const total = Number(countResult.total);

    const employees = await query
      .select(
        'employees.id',
        'employees.public_id',
        'employees.employee_number',
        'employees.first_name',
        'employees.middle_name',
        'employees.last_name',
        'employees.date_of_birth',
        'employees.gender',
        'employees.marital_status',
        'employees.nationality',
        'employees.is_active',
        'employees.created_at',
      )
      .orderBy('employees.last_name')
      .orderBy('employees.first_name')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: employees,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async getCurrentAssignmentsForEmployees(companyId, employeeIds, db = knex) {
    if (employeeIds.length === 0) return [];
    const rows = await db('employee_assignments as a')
      .leftJoin('branches as b', function () {
        this.on('a.branch_id', 'b.id').andOn('a.company_id', 'b.company_id');
      })
      .leftJoin('departments as d', function () {
        this.on('a.department_id', 'd.id').andOn('a.company_id', 'd.company_id');
      })
      .leftJoin('designations as ds', function () {
        this.on('a.designation_id', 'ds.id').andOn('a.company_id', 'ds.company_id');
      })
      .leftJoin('employees as mgr', function () {
        this.on('a.reports_to_employee_id', 'mgr.id').andOn('a.company_id', 'mgr.company_id');
      })
      .where('a.company_id', companyId)
      .where('a.is_primary', true)
      .whereNull('a.effective_to')
      .whereIn('a.employee_id', employeeIds)
      .select(
        'a.employee_id',
        'a.public_id',
        'a.effective_from',
        'a.effective_to',
        'a.is_primary',
        'a.reports_to_employee_id',
        'b.public_id as branch_public_id',
        'b.name as branch_name',
        'd.public_id as department_public_id',
        'd.name as department_name',
        'ds.public_id as designation_public_id',
        'ds.name as designation_name',
        'mgr.public_id as reports_to_public_id',
        'mgr.first_name as reports_to_first_name',
        'mgr.last_name as reports_to_last_name',
      )
      .orderBy('a.effective_from', 'desc');

    const byEmployee = new Map();
    for (const row of rows) {
      if (!byEmployee.has(row.employee_id)) byEmployee.set(row.employee_id, row);
    }
    return [...byEmployee.values()];
  }

  async getCurrentEmploymentForEmployees(companyId, employeeIds, db = knex) {
    if (employeeIds.length === 0) return [];
    const rows = await db('employment_records as er')
      .leftJoin('employment_types as et', function () {
        this.on('er.employment_type_id', 'et.id').andOn('er.company_id', 'et.company_id');
      })
      .where('er.company_id', companyId)
      .where('er.is_active', true)
      .whereIn('er.employee_id', employeeIds)
      .select(
        'er.employee_id',
        'er.public_id',
        'er.employment_status',
        'er.start_date',
        'er.end_date',
        'er.probation_start_date',
        'er.probation_end_date',
        'er.confirmation_date',
        'er.contract_reference',
        'et.public_id as employment_type_public_id',
        'et.name as employment_type_name',
        'et.code as employment_type_code',
      )
      .orderBy('er.start_date', 'desc');

    const byEmployee = new Map();
    for (const row of rows) {
      if (!byEmployee.has(row.employee_id)) byEmployee.set(row.employee_id, row);
    }
    return [...byEmployee.values()];
  }

  async list(companyId, { page = 1, pageSize = 25, search } = {}, db = knex) {
    const result = await this.listDirectory(companyId, { page, pageSize, search }, db);
    return result;
  }

  async create(companyId, data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('employees').insert({
      company_id: companyId,
      public_id: publicId,
      employee_number: data.employee_number,
      first_name: data.first_name,
      middle_name: data.middle_name || null,
      last_name: data.last_name,
      date_of_birth: data.date_of_birth || null,
      gender: data.gender || null,
      marital_status: data.marital_status || null,
      nationality: data.nationality || null,
      national_id_encrypted: data.national_id_encrypted || null,
      national_id_key_id: data.national_id_key_id || null,
      national_id_blind_index: data.national_id_blind_index || null,
      is_active: true,
    });

    return db('employees').where({ company_id: companyId, id }).first();
  }

  async update(companyId, publicId, data, db = knex) {
    await db('employees')
      .where({ company_id: companyId, public_id: publicId })
      .update({ ...data, updated_at: db.fn.now() });

    return db('employees').where({ company_id: companyId, public_id: publicId }).first();
  }

  async setActive(companyId, publicId, isActive, db = knex) {
    await db('employees')
      .where({ company_id: companyId, public_id: publicId })
      .update({ is_active: isActive, updated_at: db.fn.now() });

    return db('employees').where({ company_id: companyId, public_id: publicId }).first();
  }

  async getFullDetails(companyId, publicId, db = knex) {
    const employee = await this.findByPublicId(companyId, publicId, db);
    if (!employee) return null;

    const [contacts, addresses, emergencyContacts, bankAccounts] = await Promise.all([
      db('employee_contacts').where({ company_id: companyId, employee_id: employee.id }),
      db('employee_addresses').where({ company_id: companyId, employee_id: employee.id }),
      db('emergency_contacts').where({ company_id: companyId, employee_id: employee.id }),
      db('employee_bank_accounts').where({ company_id: companyId, employee_id: employee.id }),
    ]);

    return {
      ...employee,
      contacts,
      addresses,
      emergency_contacts: emergencyContacts,
      bank_accounts: bankAccounts,
    };
  }

  async getCurrentAssignment(companyId, employeeId, db = knex) {
    return db('employee_assignments')
      .where({
        company_id: companyId,
        employee_id: employeeId,
        is_primary: true,
        effective_to: null,
      })
      .first();
  }

  async getAssignmentHistory(companyId, employeeId, db = knex) {
    return db('employee_assignments as a')
      .leftJoin('branches as b', function () {
        this.on('a.branch_id', 'b.id').andOn('a.company_id', 'b.company_id');
      })
      .leftJoin('departments as d', function () {
        this.on('a.department_id', 'd.id').andOn('a.company_id', 'd.company_id');
      })
      .leftJoin('designations as ds', function () {
        this.on('a.designation_id', 'ds.id').andOn('a.company_id', 'ds.company_id');
      })
      .leftJoin('grades as g', function () {
        this.on('a.grade_id', 'g.id').andOn('a.company_id', 'g.company_id');
      })
      .leftJoin('employees as mgr', function () {
        this.on('a.reports_to_employee_id', 'mgr.id').andOn('a.company_id', 'mgr.company_id');
      })
      .where({ 'a.company_id': companyId, 'a.employee_id': employeeId })
      .select(
        'a.id',
        'a.public_id',
        'a.employment_record_id',
        'a.branch_id',
        'a.department_id',
        'a.designation_id',
        'a.grade_id',
        'a.is_primary',
        'a.reports_to_employee_id',
        'a.effective_from',
        'a.effective_to',
        'a.assignment_status',
        'a.change_reason',
        'a.created_at',
        'b.public_id as branch_public_id',
        'b.name as branch_name',
        'd.public_id as department_public_id',
        'd.name as department_name',
        'ds.public_id as designation_public_id',
        'ds.name as designation_name',
        'g.public_id as grade_public_id',
        'g.name as grade_name',
        'mgr.public_id as reports_to_public_id',
        'mgr.first_name as reports_to_first_name',
        'mgr.last_name as reports_to_last_name',
      )
      .orderBy('a.effective_from', 'desc');
  }

  async linkToUserAccount(companyId, employeeId, userId, db = knex) {
    const [id] = await db('employee_accounts').insert({
      public_id: crypto.randomUUID(),
      company_id: companyId,
      employee_id: employeeId,
      user_id: userId,
    });

    return db('employee_accounts').where({ company_id: companyId, id }).first();
  }

  async getLinkedUserAccount(companyId, employeeId, db = knex) {
    return db('employee_accounts as ea')
      .join('users as u', 'ea.user_id', 'u.id')
      .where({ 'ea.company_id': companyId, 'ea.employee_id': employeeId })
      .select(
        'ea.id',
        'ea.public_id',
        'u.public_id as user_public_id',
        'u.email',
        'u.first_name',
        'u.last_name',
        'u.is_active',
      )
      .first();
  }

  async unlinkUserAccount(companyId, employeeId, db = knex) {
    await db('employee_accounts').where({ company_id: companyId, employee_id: employeeId }).del();
  }

  async findByLinkedUser(companyId, userId, db = knex) {
    return db('employee_accounts as ea')
      .join('employees as e', function () {
        this.on('ea.employee_id', 'e.id').andOn('ea.company_id', 'e.company_id');
      })
      .where({ 'ea.company_id': companyId, 'ea.user_id': userId, 'e.is_active': true })
      .select('e.*')
      .first();
  }
}

export default new EmployeeModel();
