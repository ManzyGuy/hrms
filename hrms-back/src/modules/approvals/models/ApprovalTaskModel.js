import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class ApprovalTaskModel {
  async findById(companyId, id, db = knex) {
    return db('approval_tasks').where({ company_id: companyId, id }).first();
  }

  async listByInstance(companyId, instanceId, db = knex) {
    return db('approval_tasks as t')
      .leftJoin('users as u', 't.assigned_user_id', 'u.id')
      .leftJoin('roles as r', function () {
        this.on('t.assigned_role_id', 'r.id').andOn('t.company_id', 'r.company_id');
      })
      .leftJoin('approval_workflow_steps as s', function () {
        this.on('t.step_id', 's.id').andOn('t.company_id', 's.company_id');
      })
      .where({ 't.company_id': companyId, 't.instance_id': instanceId })
      .select(
        't.id',
        't.public_id',
        't.status',
        't.due_at',
        't.acted_at',
        't.delegated_from_user_id',
        's.public_id as step_public_id',
        's.step_order',
        's.step_name',
        'u.public_id as assigned_user_public_id',
        'u.first_name as assigned_user_first_name',
        'u.last_name as assigned_user_last_name',
        'r.public_id as assigned_role_public_id',
        'r.name as assigned_role_name',
        'r.code as assigned_role_code',
      )
      .orderBy('s.step_order', 'asc')
      .orderBy('t.id', 'asc');
  }

  async create(companyId, data, db = knex) {
    const [id] = await db('approval_tasks').insert({
      company_id: companyId,
      public_id: crypto.randomUUID(),
      instance_id: data.instance_id,
      step_id: data.step_id,
      assigned_user_id: data.assigned_user_id || null,
      assigned_role_id: data.assigned_role_id || null,
      delegated_from_user_id: data.delegated_from_user_id || null,
      status: data.status || 'pending',
      due_at: data.due_at || null,
      is_active: true,
    });

    return db('approval_tasks').where({ company_id: companyId, id }).first();
  }

  async updateStatus(companyId, id, status, data = {}, db = knex) {
    const payload = { status, updated_at: db.fn.now() };
    if (data.acted_at !== undefined) payload.acted_at = data.acted_at;
    if (data.delegated_from_user_id !== undefined) payload.delegated_from_user_id = data.delegated_from_user_id;
    await db('approval_tasks').where({ company_id: companyId, id }).update(payload);
    return db('approval_tasks').where({ company_id: companyId, id }).first();
  }

  async findPendingForStep(companyId, instanceId, stepId, db = knex) {
    return db('approval_tasks')
      .where({
        company_id: companyId,
        instance_id: instanceId,
        step_id: stepId,
        status: 'pending',
      })
      .orderBy('id', 'asc');
  }

  async cancelPendingForInstance(companyId, instanceId, db = knex) {
    await db('approval_tasks')
      .where({ company_id: companyId, instance_id: instanceId })
      .whereIn('status', ['pending', 'blocked'])
      .update({ status: 'cancelled', updated_at: db.fn.now() });
  }

  async cancelPendingForStep(companyId, instanceId, stepId, db = knex) {
    await db('approval_tasks')
      .where({ company_id: companyId, instance_id: instanceId, step_id: stepId })
      .whereIn('status', ['pending', 'blocked'])
      .update({ status: 'cancelled', updated_at: db.fn.now() });
  }
}

export default new ApprovalTaskModel();
