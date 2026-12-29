import knex from '../../../database/knex.js';

class AuditLogModel {
  async listByEntity(companyId, entityType, entityPublicId, { page = 1, pageSize = 50 } = {}, db = knex) {
    const query = db('audit_logs').where({
      company_id: companyId,
      entity_type: entityType,
      entity_public_id: entityPublicId,
    });

    const countResult = await query.clone().count('id as total').first();
    const total = Number(countResult.total);

    const logs = await query
      .leftJoin('users', 'audit_logs.user_id', 'users.id')
      .select(
        'audit_logs.id',
        'audit_logs.action',
        'audit_logs.entity_type',
        'audit_logs.entity_public_id',
        'audit_logs.details',
        'audit_logs.ip_address',
        'audit_logs.created_at',
        'users.first_name as actor_first_name',
        'users.last_name as actor_last_name',
      )
      .orderBy('audit_logs.created_at', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: logs,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async listByCompany(
    companyId,
    { page = 1, pageSize = 25, action, entityType, entityPublicId, from, to } = {},
    db = knex,
  ) {
    const query = db('audit_logs').where({ 'audit_logs.company_id': companyId });

    if (action) query.where('audit_logs.action', action);
    if (entityType) query.where('audit_logs.entity_type', entityType);
    if (entityPublicId) query.where('audit_logs.entity_public_id', entityPublicId);
    if (from) query.where('audit_logs.created_at', '>=', `${from} 00:00:00`);
    if (to) query.where('audit_logs.created_at', '<=', `${to} 23:59:59`);

    const countResult = await query.clone().count('audit_logs.id as total').first();
    const total = Number(countResult.total);

    const logs = await query
      .leftJoin('users', 'audit_logs.user_id', 'users.id')
      .select(
        'audit_logs.id',
        'audit_logs.action',
        'audit_logs.entity_type',
        'audit_logs.entity_public_id',
        'audit_logs.details',
        'audit_logs.ip_address',
        'audit_logs.created_at',
        'users.public_id as actor_public_id',
        'users.first_name as actor_first_name',
        'users.last_name as actor_last_name',
      )
      .orderBy('audit_logs.created_at', 'desc')
      .orderBy('audit_logs.id', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: logs,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async create(data, db = knex) {
    const [id] = await db('audit_logs').insert({
      company_id: data.company_id || null,
      user_id: data.user_id || null,
      action: data.action,
      entity_type: data.entity_type,
      entity_public_id: data.entity_public_id || null,
      details: data.details ? JSON.stringify(data.details) : null,
      ip_address: data.ip_address || null,
      user_agent: data.user_agent || null,
      created_at: db.fn.now(),
    });

    return db('audit_logs').where({ id }).first();
  }

  async listByUser(companyId, userId, { page = 1, pageSize = 50 } = {}, db = knex) {
    const query = db('audit_logs').where({ company_id: companyId, user_id: userId });

    const countResult = await query.clone().count('id as total').first();
    const total = Number(countResult.total);

    const logs = await query
      .select('id', 'action', 'entity_type', 'entity_public_id', 'details', 'ip_address', 'created_at')
      .orderBy('created_at', 'desc')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: logs,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }
}

export default new AuditLogModel();
