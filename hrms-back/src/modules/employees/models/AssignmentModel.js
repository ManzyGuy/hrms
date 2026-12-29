import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class AssignmentModel {
  async listByEmployee(companyId, employeeId, db = knex) {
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
      .leftJoin('employment_records as er', function () {
        this.on('a.employment_record_id', 'er.id').andOn('a.company_id', 'er.company_id');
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
        'er.public_id as employment_record_public_id',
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

  async findByPublicId(companyId, employeeId, publicId, db = knex) {
    return db('employee_assignments')
      .where({ company_id: companyId, employee_id: employeeId, public_id: publicId })
      .first();
  }

  async create(companyId, employeeId, data, db = knex) {
    const [id] = await db('employee_assignments').insert({
      company_id: companyId,
      public_id: crypto.randomUUID(),
      employee_id: employeeId,
      employment_record_id: data.employment_record_id,
      branch_id: data.branch_id || null,
      department_id: data.department_id || null,
      designation_id: data.designation_id || null,
      grade_id: data.grade_id || null,
      is_primary: data.is_primary !== undefined ? data.is_primary : true,
      reports_to_employee_id: data.reports_to_employee_id || null,
      effective_from: data.effective_from,
      effective_to: data.effective_to || null,
      assignment_status: data.assignment_status || 'active',
      change_reason: data.change_reason || null,
      is_active: true,
    });

    return db('employee_assignments').where({ company_id: companyId, id }).first();
  }

  async update(companyId, publicId, data, db = knex) {
    await db('employee_assignments')
      .where({ company_id: companyId, public_id: publicId })
      .update({ ...data, updated_at: db.fn.now() });

    return db('employee_assignments').where({ company_id: companyId, public_id: publicId }).first();
  }

  /**
   * Overlap check for primary assignments in one employment episode.
   * Faces the row with FOR UPDATE inside the caller's transaction.
   */
  async findOverlappingPrimary(
    companyId,
    employmentRecordId,
    effectiveFrom,
    effectiveTo,
    excludeId = null,
    db = knex,
  ) {
    const newTo = effectiveTo || '9999-12-31';
    let query = db('employee_assignments')
      .where({
        company_id: companyId,
        employment_record_id: employmentRecordId,
        is_primary: true,
        is_active: true,
      })
      .where('effective_from', '<=', newTo)
      .andWhere(function () {
        this.whereNull('effective_to').orWhere('effective_to', '>=', effectiveFrom);
      });

    if (excludeId) query = query.whereNot('id', excludeId);
    return query.forUpdate().first();
  }

  async findCurrentPrimaryForUpdate(companyId, employeeId, db = knex) {
    return db('employee_assignments')
      .where({
        company_id: companyId,
        employee_id: employeeId,
        is_primary: true,
        effective_to: null,
        is_active: true,
      })
      .first();
  }
}

export default new AssignmentModel();
