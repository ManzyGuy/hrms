import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class ApprovalInstanceModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('approval_instances')
      .where({ company_id: companyId, public_id: publicId })
      .first();
  }

  async findByEntity(companyId, entityType, entityId, db = knex) {
    return db('approval_instances')
      .where({ company_id: companyId, entity_type: entityType, entity_id: entityId })
      .orderBy('id', 'desc')
      .first();
  }

  async listPendingForApprover(companyId, userId, { page = 1, pageSize = 25 } = {}, db = knex) {
    const query = db('approval_instances')
      .where({
        'approval_instances.company_id': companyId,
        'approval_instances.status': 'pending',
      })
      .whereExists(function () {
        this.select(db.raw(1))
          .from('approval_tasks')
          .where({
            'approval_tasks.company_id': companyId,
            'approval_tasks.status': 'pending',
          })
          .whereRaw('approval_tasks.instance_id = approval_instances.id')
          .whereRaw('approval_tasks.step_id = approval_instances.current_step_id')
          .andWhere(function () {
            this.where('approval_tasks.assigned_user_id', userId).orWhereExists(function () {
              this.select(db.raw(1))
                .from('membership_roles')
                .join('company_memberships', function () {
                  this.on('membership_roles.membership_id', 'company_memberships.id')
                    .andOn('membership_roles.company_id', 'company_memberships.company_id');
                })
                .where({
                  'company_memberships.user_id': userId,
                  'company_memberships.company_id': companyId,
                  'company_memberships.is_active': true,
                })
                .whereRaw('membership_roles.role_id = approval_tasks.assigned_role_id');
            });
          });
      });

    const countResult = await query.clone().count('approval_instances.id as total').first();
    const total = Number(countResult.total);

    const instances = await query
      .leftJoin('approval_workflows', 'approval_instances.workflow_id', 'approval_workflows.id')
      .leftJoin('users as requesters', 'approval_instances.requested_by_user_id', 'requesters.id')
      .select(
        'approval_instances.id',
        'approval_instances.public_id',
        'approval_instances.entity_type',
        'approval_instances.entity_id',
        'approval_instances.status',
        'approval_instances.cycle_no',
        'approval_instances.due_at',
        'approval_instances.created_at',
        'approval_workflows.name as workflow_name',
        'requesters.first_name as requester_first_name',
        'requesters.last_name as requester_last_name',
      )
      .orderBy('approval_instances.created_at', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: instances,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async listInstances(
    companyId,
    { page = 1, pageSize = 25, status, entityType, requestedByUserId } = {},
    db = knex,
  ) {
    const query = db('approval_instances as i').where('i.company_id', companyId);
    if (status) query.where('i.status', status);
    if (entityType) query.where('i.entity_type', entityType);
    if (requestedByUserId) query.where('i.requested_by_user_id', requestedByUserId);

    const countResult = await query.clone().count('i.id as total').first();
    const total = Number(countResult.total);

    const rows = await query
      .leftJoin('approval_workflows as w', 'i.workflow_id', 'w.id')
      .leftJoin('users as ru', 'i.requested_by_user_id', 'ru.id')
      .select(
        'i.id',
        'i.public_id',
        'i.entity_type',
        'i.entity_id',
        'i.status',
        'i.cycle_no',
        'i.due_at',
        'i.current_step_id',
        'i.created_at',
        'i.updated_at',
        'w.public_id as workflow_public_id',
        'w.name as workflow_name',
        'w.code as workflow_code',
        'ru.public_id as requester_public_id',
        'ru.first_name as requester_first_name',
        'ru.last_name as requester_last_name',
      )
      .orderBy('i.created_at', 'desc')
      .orderBy('i.id', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: rows,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async findById(companyId, id, db = knex) {
    return db('approval_instances').where({ company_id: companyId, id }).first();
  }

  async create(companyId, data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('approval_instances').insert({
      company_id: companyId,
      public_id: publicId,
      workflow_id: data.workflow_id,
      entity_type: data.entity_type,
      entity_id: data.entity_id,
      requested_by_user_id: data.requested_by_user_id,
      status: 'pending',
      current_step_id: data.current_step_id || null,
      cycle_no: data.cycle_no || 1,
      due_at: data.due_at || null,
    });

    return db('approval_instances').where({ company_id: companyId, id }).first();
  }

  async updateStatus(companyId, publicId, status, currentStepId = null, db = knex) {
    await db('approval_instances')
      .where({ company_id: companyId, public_id: publicId })
      .update({
        status,
        current_step_id: currentStepId,
        updated_at: db.fn.now(),
      });

    return db('approval_instances').where({ company_id: companyId, public_id: publicId }).first();
  }

  async incrementCycle(companyId, publicId, db = knex) {
    await db('approval_instances')
      .where({ company_id: companyId, public_id: publicId })
      .update({
        cycle_no: db.raw('cycle_no + 1'),
        status: 'pending',
        updated_at: db.fn.now(),
      });

    return db('approval_instances').where({ company_id: companyId, public_id: publicId }).first();
  }
}

export default new ApprovalInstanceModel();
