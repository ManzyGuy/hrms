import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class BranchModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('branches')
      .where({ company_id: companyId, public_id: publicId, is_active: true })
      .first();
  }

  async getByPublicId(companyId, publicId, db = knex) {
    return db('branches').where({ company_id: companyId, public_id: publicId }).first();
  }

  async findByCode(companyId, code, db = knex) {
    return db('branches')
      .where({ company_id: companyId, code, is_active: true })
      .first();
  }

  async listByCompany(companyId, { page = 1, pageSize = 25, search } = {}, db = knex) {
    let query = db('branches').where({ company_id: companyId, is_active: true });

    if (search) {
      query = query.where(function () {
        this.where('name', 'like', `%${search}%`)
          .orWhere('code', 'like', `%${search}%`)
          .orWhere('location', 'like', `%${search}%`);
      });
    }

    const countResult = await query.clone().count('id as total').first();
    const total = Number(countResult.total);

    const branches = await query
      .select('id', 'public_id', 'name', 'code', 'location', 'created_at')
      .orderBy('name')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: branches,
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
    const [id] = await db('branches').insert({
      company_id: companyId,
      public_id: publicId,
      name: data.name,
      code: data.code,
      location: data.location || null,
      is_active: true,
    });

    return db('branches').where({ company_id: companyId, id }).first();
  }

  async update(companyId, publicId, data, db = knex) {
    await db('branches')
      .where({ company_id: companyId, public_id: publicId })
      .update({ ...data, updated_at: db.fn.now() });

    return db('branches').where({ company_id: companyId, public_id: publicId }).first();
  }

  async getEmployeeCount(companyId, branchId, db = knex) {
    const result = await db('employee_assignments')
      .where({
        company_id: companyId,
        branch_id: branchId,
        is_primary: true,
        effective_to: null,
      })
      .count('employee_id as count')
      .first();

    return Number(result.count);
  }
}

export default new BranchModel();
