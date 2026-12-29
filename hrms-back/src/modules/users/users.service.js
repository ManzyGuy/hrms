import argon2 from 'argon2';
import knex from '../../database/knex.js';
import UserModel from './models/UserModel.js';
import MembershipModel from './models/MembershipModel.js';
import RoleModel from './models/RoleModel.js';
import PermissionModel from './models/PermissionModel.js';
import SessionModel from '../auth/models/SessionModel.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';

function isDuplicateError(err) {
  return err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062;
}

function serializeUserRow(row) {
  return {
    public_id: row.user_public_id,
    membership_public_id: row.membership_public_id,
    email: row.email,
    first_name: row.first_name,
    last_name: row.last_name,
    is_active: !!row.user_is_active,
    membership_is_active: !!row.membership_is_active,
    is_platform_admin: !!row.is_platform_admin,
    last_login_at: row.last_login_at,
  };
}

async function requireMember(companyId, userPublicId, db = knex) {
  const user = await UserModel.findByPublicIdAny(userPublicId, db);
  if (!user) throw new NotFoundError('User not found');

  const membership = await MembershipModel.findByUserAndCompany(user.id, companyId, db);
  if (!membership) throw new NotFoundError('User not found');

  return { user, membership };
}

export async function listUsers(companyId, { page, pageSize, search }) {
  const result = await MembershipModel.listByCompany(companyId, { page, pageSize, search });
  return {
    data: result.data.map(serializeUserRow),
    pagination: result.pagination,
  };
}

export async function getUser(companyId, userPublicId) {
  const { user, membership } = await requireMember(companyId, userPublicId);
  const roles = await MembershipModel.getRoles(companyId, membership.id);

  return {
    public_id: user.public_id,
    email: user.email,
    first_name: user.first_name,
    last_name: user.last_name,
    is_active: !!user.is_active,
    is_platform_admin: !!user.is_platform_admin,
    last_login_at: user.last_login_at,
    created_at: user.created_at,
    membership: {
      public_id: membership.public_id,
      is_active: !!membership.is_active,
      created_at: membership.created_at,
      roles: roles.map((role) => ({
        public_id: role.public_id,
        name: role.name,
        code: role.code,
        description: role.description,
        is_system_role: !!role.is_system_role,
      })),
    },
  };
}

export async function createUser(companyId, data) {
  const existing = await UserModel.findByEmail(data.email);
  if (existing) throw new ConflictError('Email already exists');

  const passwordHash = await argon2.hash(data.password, { type: argon2.argon2id });

  let userPublicId;
  try {
    await knex.transaction(async (trx) => {
      const user = await UserModel.create(
        {
          email: data.email,
          password_hash: passwordHash,
          first_name: data.first_name,
          last_name: data.last_name,
          is_active: true,
        },
        trx,
      );
      userPublicId = user.public_id;

      const membership = await MembershipModel.create(
        { companyId, userId: user.id },
        trx,
      );

      const rolePublicIds = data.role_public_ids || [];
      for (const rolePublicId of rolePublicIds) {
        const role = await RoleModel.findByPublicId(companyId, rolePublicId, trx);
        if (!role) throw new BadRequestError('Role not found in the active company');
        await MembershipModel.assignRole(companyId, membership.id, role.id, trx);
      }
    });
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Email already exists');
    throw err;
  }

  return getUser(companyId, userPublicId);
}

export async function updateUser(companyId, userPublicId, data, actorUser) {
  const { user } = await requireMember(companyId, userPublicId);

  const payload = {};
  if (data.first_name !== undefined) payload.first_name = data.first_name;
  if (data.last_name !== undefined) payload.last_name = data.last_name;
  if (data.email !== undefined) payload.email = data.email;

  if (data.is_platform_admin !== undefined) {
    if (!actorUser?.is_platform_admin) {
      throw new ForbiddenError('Only a platform administrator can change the platform administrator flag');
    }
    payload.is_platform_admin = data.is_platform_admin;
  }

  if (payload.email && payload.email.toLowerCase() !== user.email) {
    const existing = await UserModel.findByEmail(payload.email);
    if (existing) throw new ConflictError('Email already exists');
  }

  try {
    await UserModel.update(user.public_id, payload);
  } catch (err) {
    if (isDuplicateError(err)) throw new ConflictError('Email already exists');
    throw err;
  }

  return getUser(companyId, userPublicId);
}

export async function setUserActive(companyId, userPublicId, isActive, actorUser) {
  const { user } = await requireMember(companyId, userPublicId);

  if (!isActive && user.id === actorUser.id) {
    throw new BadRequestError('You cannot deactivate your own account');
  }

  await UserModel.setActive(user.public_id, isActive);

  if (!isActive) {
    // SDS Section 15.1: revoke sessions on deactivation.
    await SessionModel.revokeAllForUser(user.id);
  }

  return getUser(companyId, userPublicId);
}

export async function listUserMemberships(companyId, userPublicId) {
  const { user } = await requireMember(companyId, userPublicId);
  return MembershipModel.listByUser(user.id);
}

export async function addUserMembership(actorUser, activeCompanyId, userPublicId, companyPublicId) {
  const user = await UserModel.findByPublicIdAny(userPublicId);
  if (!user) throw new NotFoundError('User not found');
  if (!user.is_active) throw new BadRequestError('User account is inactive');

  let targetCompanyId = activeCompanyId;
  if (companyPublicId) {
    const targetCompany = await knex('companies')
      .where({ public_id: companyPublicId, is_active: true })
      .first();
    if (!targetCompany) throw new NotFoundError('Company not found');
    targetCompanyId = targetCompany.id;
  }

  if (targetCompanyId !== activeCompanyId) {
    const allowed = await PermissionModel.userHasPermission(
      actorUser.id,
      targetCompanyId,
      'users.manage',
    );
    if (!allowed) throw new ForbiddenError();
  }

  const existing = await MembershipModel.findByUserAndCompany(user.id, targetCompanyId);
  if (existing?.is_active) {
    throw new ConflictError('User is already a member of this company');
  }

  let membership;
  if (existing) {
    membership = await MembershipModel.setActive(targetCompanyId, existing.public_id, true);
  } else {
    membership = await MembershipModel.create({ companyId: targetCompanyId, userId: user.id });
  }

  const company = await knex('companies').where({ id: targetCompanyId }).first('public_id');

  return {
    membership_public_id: membership.public_id,
    user_public_id: user.public_id,
    company_public_id: company.public_id,
    is_active: !!membership.is_active,
  };
}

export async function removeMembership(companyId, membershipPublicId, actorUser) {
  const membership = await MembershipModel.findByPublicId(companyId, membershipPublicId);
  if (!membership) throw new NotFoundError('Membership not found');
  if (membership.user_id === actorUser.id) {
    throw new BadRequestError('You cannot remove your own membership');
  }

  await MembershipModel.setActive(companyId, membershipPublicId, false);
  await SessionModel.revokeForUserCompany(membership.user_id, companyId);

  return {
    membership_public_id: membership.public_id,
    is_active: false,
  };
}

export async function listMembershipRoles(companyId, membershipPublicId) {
  const membership = await MembershipModel.findByPublicId(companyId, membershipPublicId);
  if (!membership) throw new NotFoundError('Membership not found');

  const roles = await MembershipModel.getRoles(companyId, membership.id);
  return roles.map((role) => ({
    public_id: role.public_id,
    name: role.name,
    code: role.code,
    description: role.description,
    is_system_role: !!role.is_system_role,
  }));
}

export async function assignMembershipRole(companyId, membershipPublicId, rolePublicId) {
  const membership = await MembershipModel.findByPublicId(companyId, membershipPublicId);
  if (!membership) throw new NotFoundError('Membership not found');
  if (!membership.is_active) throw new BadRequestError('Membership is inactive');

  const role = await RoleModel.findByPublicId(companyId, rolePublicId);
  if (!role) throw new NotFoundError('Role not found');

  await MembershipModel.assignRole(companyId, membership.id, role.id);

  // SDS Section 15.1: revoke sessions on role change.
  await SessionModel.revokeAllForUser(membership.user_id);

  return listMembershipRoles(companyId, membershipPublicId);
}

export async function removeMembershipRole(companyId, membershipPublicId, rolePublicId) {
  const membership = await MembershipModel.findByPublicId(companyId, membershipPublicId);
  if (!membership) throw new NotFoundError('Membership not found');

  const role = await RoleModel.getByPublicId(companyId, rolePublicId);
  if (!role) throw new NotFoundError('Role not found');

  await MembershipModel.removeRole(companyId, membership.id, role.id);

  // SDS Section 15.1: revoke sessions on role change.
  await SessionModel.revokeAllForUser(membership.user_id);

  return listMembershipRoles(companyId, membershipPublicId);
}
