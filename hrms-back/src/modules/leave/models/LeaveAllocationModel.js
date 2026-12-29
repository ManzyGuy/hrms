import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class LeaveAllocationModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('employee_leave_allocations')
      .where({ company_id: companyId, public_id: publicId })
      .first();
  }

  async findByEmployeeAndType(companyId, employeeId, leaveTypeId, cycleStartDate, db = knex) {
    return db('employee_leave_allocations')
      .where({
        company_id: companyId,
        employee_id: employeeId,
        leave_type_id: leaveTypeId,
        cycle_start_date: cycleStartDate,
      })
      .first();
  }

  async listByEmployee(companyId, employeeId, db = knex) {
    return db('employee_leave_allocations')
      .leftJoin('leave_types', function () {
        this.on('employee_leave_allocations.leave_type_id', 'leave_types.id')
          .andOn('employee_leave_allocations.company_id', 'leave_types.company_id');
      })
      .where({
        'employee_leave_allocations.company_id': companyId,
        'employee_leave_allocations.employee_id': employeeId,
      })
      .select(
        'employee_leave_allocations.*',
        'leave_types.name as leave_type_name',
        'leave_types.code as leave_type_code',
      )
      .orderBy('employee_leave_allocations.cycle_start_date', 'desc');
  }

  async create(companyId, data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('employee_leave_allocations').insert({
      company_id: companyId,
      public_id: publicId,
      employee_id: data.employee_id,
      leave_type_id: data.leave_type_id,
      leave_policy_entitlement_id: data.leave_policy_entitlement_id || null,
      cycle_start_date: data.cycle_start_date,
      cycle_end_date: data.cycle_end_date,
    });

    return db('employee_leave_allocations').where({ company_id: companyId, id }).first();
  }

  async lockForUpdate(companyId, allocationId, db = knex) {
    return db('employee_leave_allocations')
      .where({ company_id: companyId, id: allocationId })
      .forUpdate()
      .first();
  }
}

export default new LeaveAllocationModel();
