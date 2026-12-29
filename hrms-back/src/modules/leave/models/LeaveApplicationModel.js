import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class LeaveApplicationModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('leave_applications')
      .where({ company_id: companyId, public_id: publicId })
      .first();
  }

  async listByEmployee(companyId, employeeId, { page = 1, pageSize = 25 } = {}, db = knex) {
    const query = db('leave_applications').where({
      'leave_applications.company_id': companyId,
      'leave_applications.employee_id': employeeId,
    });

    const countResult = await query.clone().count('leave_applications.id as total').first();
    const total = Number(countResult.total);

    const applications = await query
      .leftJoin('leave_types', function () {
        this.on('leave_applications.leave_type_id', 'leave_types.id')
          .andOn('leave_applications.company_id', 'leave_types.company_id');
      })
      .select(
        'leave_applications.id',
        'leave_applications.public_id',
        'leave_applications.start_date',
        'leave_applications.end_date',
        'leave_applications.total_days',
        'leave_applications.status',
        'leave_applications.created_at',
        'leave_types.name as leave_type_name',
      )
      .orderBy('leave_applications.created_at', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: applications,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async create(companyId, data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('leave_applications').insert({
      company_id: companyId,
      public_id: publicId,
      employee_id: data.employee_id,
      leave_type_id: data.leave_type_id,
      approval_instance_id: data.approval_instance_id,
      start_date: data.start_date,
      end_date: data.end_date,
      start_day_type: data.start_day_type || 'full',
      end_day_type: data.end_day_type || 'full',
      total_days: data.total_days,
      reason: data.reason || null,
      covering_employee_id: data.covering_employee_id || null,
      status: 'pending',
    });

    return db('leave_applications').where({ company_id: companyId, id }).first();
  }

  async updateStatus(companyId, publicId, status, db = knex) {
    await db('leave_applications')
      .where({ company_id: companyId, public_id: publicId })
      .update({ status, updated_at: db.fn.now() });

    return db('leave_applications').where({ company_id: companyId, public_id: publicId }).first();
  }
}

export default new LeaveApplicationModel();
