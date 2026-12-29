import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class DocumentCategoryModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('document_categories')
      .where({ company_id: companyId, public_id: publicId, is_active: true })
      .first();
  }

  async findByCode(companyId, code, db = knex) {
    return db('document_categories')
      .where({ company_id: companyId, code, is_active: true })
      .first();
  }

  async listByCompany(companyId, db = knex) {
    return db('document_categories')
      .where({ company_id: companyId, is_active: true })
      .select('id', 'public_id', 'name', 'code', 'description')
      .orderBy('name');
  }

  async create(companyId, data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('document_categories').insert({
      company_id: companyId,
      public_id: publicId,
      name: data.name,
      code: data.code,
      description: data.description || null,
      is_active: true,
    });

    return db('document_categories').where({ company_id: companyId, id }).first();
  }

  async update(companyId, publicId, data, db = knex) {
    await db('document_categories')
      .where({ company_id: companyId, public_id: publicId })
      .update({ ...data, updated_at: db.fn.now() });

    return db('document_categories').where({ company_id: companyId, public_id: publicId }).first();
  }
}

export default new DocumentCategoryModel();
