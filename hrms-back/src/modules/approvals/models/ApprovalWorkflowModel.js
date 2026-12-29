import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class ApprovalWorkflowModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('approval_workflows')
      .where({ company_id: companyId, public_id: publicId, is_active: true })
      .first();
  }

  async findAnyByPublicId(companyId, publicId, db = knex) {
    return db('approval_workflows')
      .where({ company_id: companyId, public_id: publicId })
      .first();
  }

  async findActiveByCode(companyId, code, db = knex) {
    return db('approval_workflows')
      .where({ company_id: companyId, code, is_active: true })
      .orderBy('version', 'desc')
      .first();
  }

  async findActiveByEntityType(companyId, entityType, db = knex) {
    return db('approval_workflows')
      .where({ company_id: companyId, entity_type: entityType, is_active: true })
      .orderBy('version', 'desc')
      .orderBy('id', 'desc')
      .first();
  }

  async findByCode(companyId, code, db = knex) {
    return db('approval_workflows')
      .where({ company_id: companyId, code })
      .orderBy('version', 'desc')
      .first();
  }

  async update(companyId, publicId, data, db = knex) {
    await db('approval_workflows')
      .where({ company_id: companyId, public_id: publicId })
      .update({ ...data, updated_at: db.fn.now() });

    return db('approval_workflows').where({ company_id: companyId, public_id: publicId }).first();
  }

  async listByCompany(companyId, { entityType } = {}, db = knex) {
    let query = db('approval_workflows').where({ company_id: companyId, is_active: true });

    if (entityType) {
      query = query.where({ entity_type: entityType });
    }

    return query
      .select('id', 'public_id', 'name', 'code', 'entity_type', 'version', 'description')
      .orderBy('name');
  }

  async create(companyId, data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('approval_workflows').insert({
      company_id: companyId,
      public_id: publicId,
      name: data.name,
      code: data.code,
      entity_type: data.entity_type,
      version: 1,
      description: data.description || null,
      is_active: true,
    });

    return db('approval_workflows').where({ company_id: companyId, id }).first();
  }

  async createNewVersion(companyId, code, data, db = knex) {
    const runInTrx = async (trx) => {
      await trx('approval_workflows')
        .where({ company_id: companyId, code, is_active: true })
        .update({ is_active: false, updated_at: trx.fn.now() });

      const maxVersion = await trx('approval_workflows')
        .where({ company_id: companyId, code })
        .max('version as max')
        .first();

      const newVersion = (maxVersion?.max || 0) + 1;

      const [id] = await trx('approval_workflows').insert({
        company_id: companyId,
        public_id: data.public_id || crypto.randomUUID(),
        name: data.name,
        code,
        entity_type: data.entity_type,
        version: newVersion,
        description: data.description || null,
        is_active: true,
      });

      return trx('approval_workflows').where({ company_id: companyId, id }).first();
    };

    return db === knex ? knex.transaction(runInTrx) : runInTrx(db);
  }

  async getSteps(companyId, workflowId, db = knex) {
    return db('approval_workflow_steps as s')
      .leftJoin('roles as ar', function () {
        this.on('s.approver_role_id', 'ar.id').andOn('s.company_id', 'ar.company_id');
      })
      .leftJoin('roles as fr', function () {
        this.on('s.fallback_role_id', 'fr.id').andOn('s.company_id', 'fr.company_id');
      })
      .leftJoin('roles as er', function () {
        this.on('s.escalation_role_id', 'er.id').andOn('s.company_id', 'er.company_id');
      })
      .leftJoin('users as u', 's.approver_user_id', 'u.id')
      .where({ 's.company_id': companyId, 's.workflow_id': workflowId })
      .select(
        's.id',
        's.public_id',
        's.step_order',
        's.step_name',
        's.approver_type',
        's.approver_role_id',
        's.approver_user_id',
        's.fallback_role_id',
        's.timeout_hours',
        's.escalation_role_id',
        'ar.public_id as approver_role_public_id',
        'ar.name as approver_role_name',
        'ar.code as approver_role_code',
        'fr.public_id as fallback_role_public_id',
        'fr.name as fallback_role_name',
        'u.public_id as approver_user_public_id',
        'u.email as approver_user_email',
        'u.first_name as approver_user_first_name',
        'u.last_name as approver_user_last_name',
        'er.public_id as escalation_role_public_id',
        'er.name as escalation_role_name',
      )
      .orderBy('s.step_order');
  }

  async addStep(companyId, workflowId, data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('approval_workflow_steps').insert({
      company_id: companyId,
      workflow_id: workflowId,
      public_id: publicId,
      step_order: data.step_order,
      step_name: data.step_name,
      approver_type: data.approver_type,
      approver_role_id: data.approver_role_id || null,
      approver_user_id: data.approver_user_id || null,
      fallback_role_id: data.fallback_role_id || null,
      timeout_hours: data.timeout_hours || null,
      escalation_role_id: data.escalation_role_id || null,
    });

    return db('approval_workflow_steps').where({ company_id: companyId, id }).first();
  }
}

export default new ApprovalWorkflowModel();
