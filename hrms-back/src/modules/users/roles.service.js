import knex from '../../database/knex.js';
import RoleModel from './models/RoleModel.js';
import PermissionModel from './models/PermissionModel.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';

function isDuplicateError(err) {
  return err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062;
}

function serializeRole(row) {
  return {
    public_id: row.public_id,
    name: row.name,
    code: row.code,
    description: row.description,
    is_system_role: !!row.is_system_role,
    is_active: row.is_active === undefined ? true : !!row.is_active,
    created_at: row.created_at,
  };
}

function serializePermission(row) {
  return {
    public_id: row.public_id,
    module: row.module,
    action: row.action,
    code: row.code,
    description: row.description,
  };
}

async function getRoleWithPermissions(companyId, publicId) {
  const role = await RoleModel.getByPublicId(companyId, publicId);
  if (!role) throw new NotFoundError('Role not found');

  const permissions = await RoleModel.getPermissions(companyId, role.id);
  return {
    ...serializeRole(role),
    permissions: permissions.map(serializePermission),
  };
}

export async function listRoles(companyId) {
  const roles = await RoleModel.listByCompany(companyId);
  return roles.map(serializeRole);
}

export async function getRole(companyId, publicId) {
  return getRoleWithPermissions(companyId, publicId);
}

export async function createRole(companyId, data) {
  try {
    const created = await RoleModel.create(companyId, {
      name: data.name,
      code: data.code,
      description: data.description ?? null,
      is_system_role: false,
    });
    return getRoleWithPermissions(companyId, created.public_id);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Role code already exists');
    throw err;
  }
}

export async function updateRole(companyId, publicId, data) {
  const role = await RoleModel.getByPublicId(companyId, publicId);
  if (!role) throw new NotFoundError('Role not found');

  if (role.is_system_role) {
    if (data.is_active === false) throw new BadRequestError('System roles cannot be deactivated');
    if (data.code !== undefined && data.code !== role.code) {
      throw new BadRequestError('System role codes cannot be changed');
    }
  }

  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.description !== undefined) payload.description = data.description;
  if (data.code !== undefined) payload.code = data.code;
  if (data.is_active !== undefined) payload.is_active = data.is_active;

  try {
    await RoleModel.update(companyId, role.public_id, payload);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Role code already exists');
    throw err;
  }

  return getRoleWithPermissions(companyId, publicId);
}

async function resolvePermissionIds(codes) {
  const ids = [];
  const errors = [];
  for (const code of codes) {
    const permission = await PermissionModel.findByCode(code);
    if (!permission) {
      errors.push({ field: 'permission_codes', message: `Unknown permission code: ${code}` });
    } else {
      ids.push(permission.id);
    }
  }
  if (errors.length > 0) {
    throw new BadRequestError('One or more permission codes are invalid', errors);
  }
  return ids;
}

export async function replaceRolePermissions(companyId, publicId, permissionCodes) {
  const role = await RoleModel.getByPublicId(companyId, publicId);
  if (!role) throw new NotFoundError('Role not found');

  const permissionIds = await resolvePermissionIds(permissionCodes);
  await knex.transaction(async (trx) => {
    await RoleModel.replacePermissions(companyId, role.id, permissionIds, trx);
  });

  return getRoleWithPermissions(companyId, publicId);
}

export async function addRolePermission(companyId, publicId, permissionCode) {
  const role = await RoleModel.getByPublicId(companyId, publicId);
  if (!role) throw new NotFoundError('Role not found');

  const permission = await PermissionModel.findByCode(permissionCode);
  if (!permission) {
    throw new BadRequestError('Unknown permission code', [
      { field: 'permission_code', message: `Unknown permission code: ${permissionCode}` },
    ]);
  }

  await RoleModel.assignPermission(companyId, role.id, permission.id);
  return getRoleWithPermissions(companyId, publicId);
}

export async function removeRolePermission(companyId, publicId, permissionCode) {
  const role = await RoleModel.getByPublicId(companyId, publicId);
  if (!role) throw new NotFoundError('Role not found');

  const permission = await PermissionModel.findByCode(permissionCode);
  if (!permission) throw new NotFoundError('Permission not found');

  await RoleModel.removePermission(companyId, role.id, permission.id);
  return getRoleWithPermissions(companyId, publicId);
}

export async function listPermissions() {
  const permissions = await PermissionModel.listAll();
  return permissions.map(serializePermission);
}
