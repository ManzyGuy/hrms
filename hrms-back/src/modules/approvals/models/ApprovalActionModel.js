import knex from '../../../database/knex.js';

class ApprovalActionModel {
  async listByInstance(companyId, instanceId, db = knex) {
    return db('approval_actions')
      .leftJoin('users', 'approval_actions.actor_user_id', 'users.id')
      .leftJoin('approval_workflow_steps', function () {
        this.on('approval_actions.step_id', 'approval_workflow_steps.id')
          .andOn('approval_actions.company_id', 'approval_workflow_steps.company_id');
      })
      .where({
        'approval_actions.company_id': companyId,
        'approval_actions.instance_id': instanceId,
      })
      .select(
        'approval_actions.id',
        'approval_actions.action',
        'approval_actions.comments',
        'approval_actions.acted_at',
        'approval_workflow_steps.step_name',
        'users.first_name as actor_first_name',
        'users.last_name as actor_last_name',
      )
      .orderBy('approval_actions.acted_at', 'asc');
  }

  async create(companyId, data, db = knex) {
    const [id] = await db('approval_actions').insert({
      company_id: companyId,
      instance_id: data.instance_id,
      step_id: data.step_id || null,
      actor_user_id: data.actor_user_id,
      action: data.action,
      comments: data.comments || null,
      acted_at: db.fn.now(),
    });

    return db('approval_actions').where({ company_id: companyId, id }).first();
  }
}

export default new ApprovalActionModel();
