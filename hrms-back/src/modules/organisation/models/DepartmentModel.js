import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class DepartmentModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('departments')
      .where({ company_id: companyId, public_id: publicId, is_active: true })
      .first();
  }

  async getByPublicId(companyId, publicId, db = knex) {
    return db('departments')
      .leftJoin('branches', function () {
        this.on('departments.branch_id', 'branches.id')
          .andOn('departments.company_id', 'branches.company_id');
      })
      .where({ 'departments.company_id': companyId, 'departments.public_id': publicId })
      .select('departments.*', 'branches.public_id as branch_public_id')
      .first();
  }

  async findByCode(companyId, code, db = knex) {
    return db('departments')
      .where({ company_id: companyId, code, is_active: true })
      .first();
  }

  async listByCompany(companyId, { page = 1, pageSize = 25, search, branchId } = {}, db = knex) {
    let query = db('departments').where({
      'departments.company_id': companyId,
      'departments.is_active': true,
    });

    if (search) {
      query = query.where(function () {
        this.where('departments.name', 'like', `%${search}%`)
          .orWhere('departments.code', 'like', `%${search}%`);
      });
    }

    if (branchId) {
      query = query.where('departments.branch_id', branchId);
    }

    const countResult = await query.clone().count('departments.id as total').first();
    const total = Number(countResult.total);

    const departments = await query
      .leftJoin('branches', function () {
        this.on('departments.branch_id', 'branches.id')
          .andOn('departments.company_id', 'branches.company_id');
      })
      .select(
        'departments.id',
        'departments.public_id',
        'departments.name',
        'departments.code',
        'branches.public_id as branch_public_id',
        'branches.name as branch_name',
        'departments.created_at',
      )
      .orderBy('departments.name')
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      data: departments,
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
    const [id] = await db('departments').insert({
      company_id: companyId,
      public_id: publicId,
      name: data.name,
      code: data.code,
      branch_id: data.branch_id || null,
      is_active: true,
    });

    return db('departments').where({ company_id: companyId, id }).first();
  }

  async update(companyId, publicId, data, db = knex) {
    await db('departments')
      .where({ company_id: companyId, public_id: publicId })
      .update({ ...data, updated_at: db.fn.now() });

    return db('departments').where({ company_id: companyId, public_id: publicId }).first();
  }
}

export default new DepartmentModel();
