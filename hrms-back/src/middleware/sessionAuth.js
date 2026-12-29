import env from '../config/env.js';
import knex from '../database/knex.js';
import SessionModel from '../modules/auth/models/SessionModel.js';
import { userRequiresMfa } from '../modules/auth/mfa.service.js';
import { UnauthorizedError } from '../utils/errors.js';

function inactivityLimitMinutes(session, roles, isPlatformAdmin) {
  const privilegedCodes = new Set(['SYSTEM_ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN']);
  const hasPrivilegedRole = roles.some((role) => privilegedCodes.has(role.code?.toUpperCase()));
  if (isPlatformAdmin || hasPrivilegedRole) return env.ADMIN_SESSION_INACTIVITY_MINUTES;
  return env.SESSION_INACTIVITY_MINUTES;
}

async function authenticate(req, _res, next, { allowMfaPending }) {
  const token = req.cookies?.[env.SESSION_COOKIE_NAME];
  const session = await SessionModel.findActiveByToken(token);
  if (!session) throw new UnauthorizedError();

  const user = await knex('users').where({ id: session.user_id, is_active: true }).first();
  if (!user) {
    await SessionModel.revoke(session.id);
    throw new UnauthorizedError();
  }

  // Use the roles in the active company. With no active company, use all of the
  // user's roles, so privileged users still get the shorter inactivity limit.
  const rolesQuery = knex('membership_roles')
    .join('roles', 'membership_roles.role_id', 'roles.id')
    .join('company_memberships', function joinMembership() {
      this.on('company_memberships.id', '=', 'membership_roles.membership_id')
        .andOn('company_memberships.company_id', '=', 'membership_roles.company_id');
    })
    .where({ 'company_memberships.user_id': user.id })
    .select('roles.code');

  if (session.company_id) {
    rolesQuery.andWhere('membership_roles.company_id', session.company_id);
  }

  const roles = await rolesQuery;

  const idleMinutes = inactivityLimitMinutes(session, roles, !!user.is_platform_admin);
  const lastActivity = new Date(session.last_activity_at);
  if (Number.isNaN(lastActivity.getTime()) || Date.now() - lastActivity.getTime() > idleMinutes * 60_000) {
    await SessionModel.revoke(session.id);
    throw new UnauthorizedError('Session expired due to inactivity');
  }

  if (!allowMfaPending && !session.mfa_verified_at) {
    const mfaRequired = await userRequiresMfa(user);
    if (mfaRequired) throw new UnauthorizedError('MFA verification required');
  }

  await SessionModel.touch(session.id);
  req.auth = { user, session };
  return next();
}

export function sessionAuth(req, res, next) {
  return authenticate(req, res, next, { allowMfaPending: false });
}

/**
 * Use only on routes needed to finish the MFA sign-in step (setup, enable,
 * verify), logout, or to read the pending session state.
 */
export function sessionAuthAllowMfaPending(req, res, next) {
  return authenticate(req, res, next, { allowMfaPending: true });
}
