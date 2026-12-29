import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class CompanyModel {
  async findByPublicId(publicId, db = knex) {
    return db('companies')
      .where({ public_id: publicId, is_active: true })
      .first();
  }

  async findById(id, db = knex) {
    return db('companies')
      .where({ id, is_active: true })
      .first();
  }

  async findByCode(code, db = knex) {
    return db('companies')
      .where({ code, is_active: true })
      .first();
  }

  async listActive(db = knex) {
    return db('companies')
      .where({ is_active: true })
      .select('id', 'public_id', 'name', 'code', 'currency', 'timezone')
      .orderBy('name');
  }

  async create(data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('companies').insert({
      public_id: publicId,
      name: data.name,
      code: data.code,
      registration_info: data.registration_info || null,
      address: data.address || null,
      contact_details: data.contact_details ? JSON.stringify(data.contact_details) : null,
      currency: data.currency || 'MWK',
      timezone: data.timezone || 'Africa/Blantyre',
      is_active: data.is_active !== undefined ? data.is_active : true,
    });

    return db('companies').where({ id }).first();
  }

  async update(publicId, data, db = knex) {
    const payload = { ...data, updated_at: db.fn.now() };
    if (payload.contact_details && typeof payload.contact_details !== 'string') {
      payload.contact_details = JSON.stringify(payload.contact_details);
    }

    await db('companies').where({ public_id: publicId }).update(payload);
    return db('companies').where({ public_id: publicId }).first();
  }
}

export default new CompanyModel();
