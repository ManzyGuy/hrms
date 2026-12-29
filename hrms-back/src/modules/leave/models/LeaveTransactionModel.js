import knex from '../../../database/knex.js';

class LeaveTransactionModel {
  async listByAllocation(companyId, allocationId, db = knex) {
    return db('leave_transactions')
      .where({ company_id: companyId, leave_allocation_id: allocationId })
      .orderBy('transaction_date', 'asc')
      .orderBy('id', 'asc');
  }

  async getBalance(companyId, allocationId, db = knex) {
    const result = await db('leave_transactions')
      .where({ company_id: companyId, leave_allocation_id: allocationId })
      .sum('days as balance')
      .first();

    return Number(result?.balance || 0);
  }

  async create(companyId, data, db = knex) {
    const currentBalance = await this.getBalance(companyId, data.leave_allocation_id, db);
    const balanceAfter = Number((currentBalance + Number.parseFloat(data.days)).toFixed(2));

    const [id] = await db('leave_transactions').insert({
      company_id: companyId,
      employee_id: data.employee_id,
      leave_allocation_id: data.leave_allocation_id,
      leave_application_id: data.leave_application_id || null,
      transaction_type: data.transaction_type,
      transaction_date: data.transaction_date,
      days: data.days,
      balance_after: balanceAfter,
      reference_type: data.reference_type || null,
      reference_id: data.reference_id || null,
      comments: data.comments || null,
      idempotency_key: data.idempotency_key || null,
      created_by_user_id: data.created_by_user_id || null,
      created_at: db.fn.now(),
    });

    return db('leave_transactions').where({ company_id: companyId, id }).first();
  }
}

export default new LeaveTransactionModel();
