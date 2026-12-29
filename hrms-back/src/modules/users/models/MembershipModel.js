import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class MembershipModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('company_memberships')
      .where({ company_id: companyId, public_id: publicId })
      .first();
  }

  async findByUserAndCompany(userId, companyId, db = knex) {
    return db('company_memberships')
      .where({ user_id: userId, company_id: companyId })
      .first();
  }

  async listByCompany(companyId, { page = 1, pageSize = 25, search } = {}, db = knex) {
    let query = db('company_memberships')
      .join('users', 'company_memberships.user_id', 'users.id')
      .where('company_memberships.company_id', companyId);

    if (search) {
      query = query.where(function () {
        this.where('users.email', 'like', `%${search}%`)
          .orWhere('users.first_name', 'like', `%${search}%`)
          .orWhere('users.last_name', 'like', `%${search}%`);
      });
    }

    const countResult = await query.clone().count('company_memberships.id as total').first();
    const total = Number(countResult.total);

    const rows = await query
      .select(
        'company_memberships.public_id as membership_public_id',
        'company_memberships.is_active as membership_is_active',
        'company_memberships.created_at as membership_created_at',
        'users.public_id as user_public_id',
        'users.email',
        'users.first_name',
        'users.last_name',
        'users.is_active as user_is_active',
        'users.is_platform_admin',
        'users.last_login_at',
      )
      .orderBy('users.last_name')
      .orderBy('users.first_name')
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

  async listByUser(userId, db = knex) {
    return db('company_memberships')
      .join('companies', 'company_memberships.company_id', 'companies.id')
      .where({ 'company_memberships.user_id': userId })
      .select(
        'company_memberships.public_id as membership_public_id',
        'company_memberships.is_active',
        'company_memberships.created_at',
        'companies.public_id as company_public_id',
        'companies.name as company_name',
        'companies.code as company_code',
      )
      .orderBy('companies.name');
  }

  async create({ companyId, userId, publicId }, db = knex) {
    const id = publicId || crypto.randomUUID();
    const [rowId] = await db('company_memberships').insert({
      public_id: id,
      company_id: companyId,
      user_id: userId,
      is_active: true,
    });
    return db('company_memberships').where({ id: rowId }).first();
  }

  async setActive(companyId, publicId, isActive, db = knex) {
    await db('company_memberships')
      .where({ company_id: companyId, public_id: publicId })
      .update({ is_active: isActive, updated_at: db.fn.now() });
    return this.findByPublicId(companyId, publicId, db);
  }

  async getRoles(companyId, membershipId, db = knex) {
    return db('membership_roles')
      .join('roles', function () {
        this.on('membership_roles.role_id', 'roles.id')
          .andOn('membership_roles.company_id', 'roles.company_id');
      })
      .where({
        'membership_roles.company_id': companyId,
        'membership_roles.membership_id': membershipId,
        'roles.is_active': true,
      })
      .select(
        'roles.public_id',
        'roles.name',
        'roles.code',
        'roles.description',
        'roles.is_system_role',
        'membership_roles.granted_at',
      )
      .orderBy('roles.name');
  }

  async assignRole(companyId, membershipId, roleId, db = knex) {
    await db('membership_roles')
      .insert({
        public_id: crypto.randomUUID(),
        company_id: companyId,
        membership_id: membershipId,
        role_id: roleId,
      })
      .onConflict(['company_id', 'membership_id', 'role_id'])
      .ignore();

    return db('membership_roles')
      .where({ company_id: companyId, membership_id: membershipId, role_id: roleId })
      .first();
  }

  async removeRole(companyId, membershipId, roleId, db = knex) {
    await db('membership_roles')
      .where({ company_id: companyId, membership_id: membershipId, role_id: roleId })
      .del();
  }

  async listUserIdsForRole(companyId, roleId, db = knex) {
    const rows = await db('membership_roles')
      .join('company_memberships', function () {
        this.on('membership_roles.membership_id', 'company_memberships.id')
          .andOn('membership_roles.company_id', 'company_memberships.company_id');
      })
      .where({
        'membership_roles.company_id': companyId,
        'membership_roles.role_id': roleId,
        'company_memberships.is_active': true,
      })
      .select('company_memberships.user_id')
      .distinct();

    return rows.map((row) => row.user_id);
  }
}

export default new MembershipModel();
