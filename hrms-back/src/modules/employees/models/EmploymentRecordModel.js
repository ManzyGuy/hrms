import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class EmploymentRecordModel {
  async listByEmployee(companyId, employeeId, db = knex) {
    return db('employment_records as er')
      .leftJoin('employment_types as et', function () {
        this.on('er.employment_type_id', 'et.id').andOn('er.company_id', 'et.company_id');
      })
      .where({ 'er.company_id': companyId, 'er.employee_id': employeeId, 'er.is_active': true })
      .select(
        'er.id',
        'er.public_id',
        'er.employment_type_id',
        'er.start_date',
        'er.end_date',
        'er.probation_start_date',
        'er.probation_end_date',
        'er.confirmation_date',
        'er.contract_reference',
        'er.employment_status',
        'er.created_at',
        'et.public_id as employment_type_public_id',
        'et.name as employment_type_name',
        'et.code as employment_type_code',
      )
      .orderBy('er.start_date', 'desc');
  }

  async findByPublicId(companyId, employeeId, publicId, db = knex) {
    return db('employment_records')
      .where({
        company_id: companyId,
        employee_id: employeeId,
        public_id: publicId,
        is_active: true,
      })
      .first();
  }

  async findById(companyId, id, db = knex) {
    return db('employment_records')
      .where({ company_id: companyId, id, is_active: true })
      .first();
  }

  async create(companyId, employeeId, data, db = knex) {
    const [id] = await db('employment_records').insert({
      company_id: companyId,
      public_id: crypto.randomUUID(),
      employee_id: employeeId,
      employment_type_id: data.employment_type_id,
      start_date: data.start_date,
      end_date: data.end_date || null,
      probation_start_date: data.probation_start_date || null,
      probation_end_date: data.probation_end_date || null,
      confirmation_date: data.confirmation_date || null,
      contract_reference: data.contract_reference || null,
      employment_status: data.employment_status || 'active',
      is_active: true,
    });

    return db('employment_records').where({ company_id: companyId, id }).first();
  }

  async update(companyId, publicId, data, db = knex) {
    await db('employment_records')
      .where({ company_id: companyId, public_id: publicId })
      .update({ ...data, updated_at: db.fn.now() });

    return db('employment_records').where({ company_id: companyId, public_id: publicId }).first();
  }

  /**
   * Find employment records for an employee that overlap the given dates.
   * Uses the inclusive effective-date convention from SDS Section 10.3.
   */
  async findOverlap(companyId, employeeId, startDate, endDate, excludeId = null, db = knex) {
    const effectiveEnd = endDate || '9999-12-31';
    let query = db('employment_records')
      .where({ company_id: companyId, employee_id: employeeId, is_active: true })
      .where('start_date', '<=', effectiveEnd)
      .andWhere(function () {
        this.whereNull('end_date').orWhere('end_date', '>=', startDate);
      });

    if (excludeId) query = query.whereNot('id', excludeId);
    return query.forUpdate().first();
  }
}

export default new EmploymentRecordModel();
