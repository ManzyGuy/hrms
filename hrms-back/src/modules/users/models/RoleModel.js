import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class RoleModel {
  async findByPublicId(companyId, publicId, db = knex) {
    return db('roles')
      .where({ company_id: companyId, public_id: publicId, is_active: true })
      .first();
  }

  async findByCode(companyId, code, db = knex) {
    return db('roles')
      .where({ company_id: companyId, code, is_active: true })
      .first();
  }

  async getByPublicId(companyId, publicId, db = knex) {
    return db('roles')
      .where({ company_id: companyId, public_id: publicId })
      .first();
  }

  async listByCompany(companyId, db = knex) {
    return db('roles')
      .where({ company_id: companyId, is_active: true })
      .select('id', 'public_id', 'name', 'code', 'description', 'is_system_role')
      .orderBy('name');
  }

  async create(companyId, data, db = knex) {
    const publicId = data.public_id || crypto.randomUUID();
    const [id] = await db('roles').insert({
      company_id: companyId,
      public_id: publicId,
      name: data.name,
      code: data.code,
      description: data.description || null,
      is_system_role: data.is_system_role || false,
      is_active: true,
    });

    return db('roles').where({ company_id: companyId, id }).first();
  }

  async getPermissions(companyId, roleId, db = knex) {
    return db('role_permissions')
      .join('roles', 'role_permissions.role_id', 'roles.id')
      .join('permissions', 'role_permissions.permission_id', 'permissions.id')
      .where({
        'roles.company_id': companyId,
        'role_permissions.role_id': roleId,
      })
      .select(
        'permissions.id',
        'permissions.public_id',
        'permissions.module',
        'permissions.action',
        'permissions.code',
      );
  }

  async assignPermission(companyId, roleId, permissionId, db = knex) {
    const role = await db('roles').where({ id: roleId, company_id: companyId }).first();
    if (!role) return null;

    await db('role_permissions')
      .insert({
        public_id: crypto.randomUUID(),
        role_id: roleId,
        permission_id: permissionId,
      })
      .onConflict(['role_id', 'permission_id'])
      .ignore();

    return db('role_permissions').where({ role_id: roleId, permission_id: permissionId }).first();
  }

  async removePermission(companyId, roleId, permissionId, db = knex) {
    const role = await db('roles').where({ id: roleId, company_id: companyId }).first();
    if (!role) return;

    await db('role_permissions')
      .where({ role_id: roleId, permission_id: permissionId })
      .del();
  }

  async replacePermissions(companyId, roleId, permissionIds, db = knex) {
    const role = await db('roles').where({ id: roleId, company_id: companyId }).first();
    if (!role) return null;

    await db('role_permissions').where({ role_id: roleId }).del();

    const uniqueIds = [...new Set(permissionIds)];
    if (uniqueIds.length > 0) {
      await db('role_permissions').insert(
        uniqueIds.map((permissionId) => ({
          public_id: crypto.randomUUID(),
          role_id: roleId,
          permission_id: permissionId,
        })),
      );
    }

    return this.getPermissions(companyId, roleId, db);
  }
  async update(companyId, publicId, data, db = knex) {
    await db('roles')
      .where({ company_id: companyId, public_id: publicId })
      .update({ ...data, updated_at: db.fn.now() });
    return db('roles').where({ company_id: companyId, public_id: publicId }).first();
  }
}

export default new RoleModel();
