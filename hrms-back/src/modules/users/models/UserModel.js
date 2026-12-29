import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class UserModel {
  async findByEmail(email, db = knex) {
    return db('users')
      .where({ email: email.toLowerCase() })
      .first();
  }

  async findByPublicId(publicId, db = knex) {
    return db('users')
      .where({ public_id: publicId, is_active: true })
      .first();
  }

  async findByPublicIdAny(publicId, db = knex) {
    return db('users').where({ public_id: publicId }).first();
  }

  async findById(id, db = knex) {
    return db('users')
      .where({ id })
      .first();
  }

  async create(data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('users').insert({
      public_id: publicId,
      email: data.email.toLowerCase(),
      password_hash: data.password_hash,
      first_name: data.first_name,
      last_name: data.last_name,
      is_platform_admin: data.is_platform_admin || false,
      is_active: data.is_active !== undefined ? data.is_active : true,
    });

    return db('users').where({ id }).first();
  }

  async update(publicId, data, db = knex) {
    const payload = { ...data, updated_at: db.fn.now() };
    if (payload.email) {
      payload.email = payload.email.toLowerCase();
    }

    await db('users').where({ public_id: publicId }).update(payload);
    return db('users').where({ public_id: publicId }).first();
  }

  async setActive(publicId, isActive, db = knex) {
    await db('users')
      .where({ public_id: publicId })
      .update({ is_active: isActive, updated_at: db.fn.now() });
    return this.findByPublicIdAny(publicId, db);
  }

  async updatePassword(userId, passwordHash, db = knex) {
    await db('users')
      .where({ id: userId })
      .update({ password_hash: passwordHash, updated_at: db.fn.now() });
  }

  async updateLastLogin(userId, db = knex) {
    await db('users')
      .where({ id: userId })
      .update({
        last_login_at: db.fn.now(),
        failed_login_attempts: 0,
        locked_until: null,
      });
  }

  async incrementFailedAttempts(userId, lockUntil = null, db = knex) {
    const updateData = {
      failed_login_attempts: db.raw('failed_login_attempts + 1'),
    };

    if (lockUntil) {
      updateData.locked_until = lockUntil;
    }

    await db('users').where({ id: userId }).update(updateData);
  }

  async getCompanyMemberships(userId, db = knex) {
    const memberships = await db('company_memberships')
      .join('companies', 'company_memberships.company_id', 'companies.id')
      .where({
        'company_memberships.user_id': userId,
        'company_memberships.is_active': true,
        'companies.is_active': true,
      })
      .select(
        'company_memberships.id as membership_id',
        'company_memberships.public_id as membership_public_id',
        'company_memberships.company_id as company_id',
        'companies.public_id as company_public_id',
        'companies.name as company_name',
        'companies.code as company_code',
      );

    if (memberships.length === 0) return memberships;

    const membershipIds = memberships.map((m) => m.membership_id);
    const roleRows = await db('membership_roles as mr')
      .join('roles as r', function () {
        this.on('mr.role_id', 'r.id').andOn('mr.company_id', 'r.company_id');
      })
      .whereIn('mr.membership_id', membershipIds)
      .where('r.is_active', true)
      .select('mr.membership_id', 'r.code as role_code');

    const rolesByMembership = new Map();
    for (const row of roleRows) {
      if (!rolesByMembership.has(row.membership_id)) rolesByMembership.set(row.membership_id, []);
      rolesByMembership.get(row.membership_id).push(row.role_code);
    }

    return memberships.map((m) => ({
      ...m,
      roles: rolesByMembership.get(m.membership_id) || [],
    }));
  }

  async getMembership(userId, companyId, db = knex) {
    return db('company_memberships')
      .where({
        user_id: userId,
        company_id: companyId,
        is_active: true,
      })
      .first();
  }

  async isMemberOfCompany(userId, companyId, db = knex) {
    const membership = await this.getMembership(userId, companyId, db);
    return !!membership;
  }
}

export default new UserModel();
