import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class DesignationModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('designations')
      .where({ company_id: companyId, public_id: publicId, is_active: true })
      .first();
  }

  async getByPublicId(companyId, publicId, db = knex) {
    return db('designations').where({ company_id: companyId, public_id: publicId }).first();
  }

  async findByCode(companyId, code, db = knex) {
    return db('designations')
      .where({ company_id: companyId, code, is_active: true })
      .first();
  }

  async listByCompany(companyId, { page = 1, pageSize = 25, search } = {}, db = knex) {
    let query = db('designations').where({ company_id: companyId, is_active: true });

    if (search) {
      query = query.where(function () {
        this.where('name', 'like', `%${search}%`)
          .orWhere('code', 'like', `%${search}%`);
      });
    }

    const countResult = await query.clone().count('id as total').first();
    const total = Number(countResult.total);

    const designations = await query
      .select('id', 'public_id', 'name', 'code', 'created_at')
      .orderBy('name')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: designations,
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
    const [id] = await db('designations').insert({
      company_id: companyId,
      public_id: publicId,
      name: data.name,
      code: data.code,
      is_active: true,
    });

    return db('designations').where({ company_id: companyId, id }).first();
  }

  async update(companyId, publicId, data, db = knex) {
    await db('designations')
      .where({ company_id: companyId, public_id: publicId })
      .update({ ...data, updated_at: db.fn.now() });

    return db('designations').where({ company_id: companyId, public_id: publicId }).first();
  }
}

export default new DesignationModel();
