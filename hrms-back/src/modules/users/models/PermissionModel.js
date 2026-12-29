import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class PermissionModel {
  async findByCode(code, db = knex) {
    return db('permissions').where({ code }).first();
  }

  async listAll(db = knex) {
    return db('permissions')
      .select('id', 'public_id', 'module', 'action', 'code', 'description')
      .orderBy('module')
      .orderBy('action');
  }

  async listByModule(module, db = knex) {
    return db('permissions')
      .where({ module })
      .select('id', 'public_id', 'action', 'code', 'description')
      .orderBy('action');
  }

  async create(data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('permissions').insert({
      public_id: publicId,
      module: data.module,
      action: data.action,
      code: data.code,
      description: data.description || null,
    });

    return db('permissions').where({ id }).first();
  }

  async userHasPermission(userId, companyId, permissionCode, db = knex) {
    const result = await db('company_memberships')
      .join('membership_roles', function () {
        this.on('company_memberships.id', 'membership_roles.membership_id')
          .andOn('company_memberships.company_id', 'membership_roles.company_id');
      })
      .join('roles', function () {
        this.on('membership_roles.role_id', 'roles.id')
          .andOn('membership_roles.company_id', 'roles.company_id');
      })
      .join('role_permissions', 'roles.id', 'role_permissions.role_id')
      .join('permissions', 'role_permissions.permission_id', 'permissions.id')
      .where({
        'company_memberships.user_id': userId,
        'company_memberships.company_id': companyId,
        'company_memberships.is_active': true,
        'roles.is_active': true,
        'permissions.code': permissionCode,
      })
      .first();

    return !!result;
  }

  async getUserPermissions(userId, companyId, db = knex) {
    return db('company_memberships')
      .join('membership_roles', function () {
        this.on('company_memberships.id', 'membership_roles.membership_id')
          .andOn('company_memberships.company_id', 'membership_roles.company_id');
      })
      .join('roles', function () {
        this.on('membership_roles.role_id', 'roles.id')
          .andOn('membership_roles.company_id', 'roles.company_id');
      })
      .join('role_permissions', 'roles.id', 'role_permissions.role_id')
      .join('permissions', 'role_permissions.permission_id', 'permissions.id')
      .where({
        'company_memberships.user_id': userId,
        'company_memberships.company_id': companyId,
        'company_memberships.is_active': true,
        'roles.is_active': true,
      })
      .select('permissions.code', 'permissions.module', 'permissions.action')
      .distinct();
  }
}

export default new PermissionModel();
