import PermissionModel from '../modules/users/models/PermissionModel.js';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../utils/errors.js';

/**
 * Require that the authenticated session has an active company.
 */
export function requireCompany(req, _res, next) {
  if (!req.auth?.session?.company_id) {
    throw new BadRequestError('No active company selected');
  }
  return next();
}

/**
 * Require a permission in the active company (SDS Section 3.3 & 15.1).
 * Permissions come from roles held by the company membership, never from the
 * platform administrator flag.
 */
/**
 * Require at least one of the listed permissions in the active company.
 */
export function requireAnyPermission(permissionCodes) {
  return async function anyPermissionMiddleware(req, _res, next) {
    if (!req.auth?.user) throw new UnauthorizedError();

    const companyId = req.auth.session?.company_id;
    if (!companyId) throw new BadRequestError('No active company selected');

    for (const code of permissionCodes) {
      // eslint-disable-next-line no-await-in-loop
      const allowed = await PermissionModel.userHasPermission(req.auth.user.id, companyId, code);
      if (allowed) return next();
    }
    throw new ForbiddenError();
  };
}

export function requirePermission(permissionCode) {
  return async function permissionMiddleware(req, _res, next) {
    if (!req.auth?.user) throw new UnauthorizedError();

    const companyId = req.auth.session?.company_id;
    if (!companyId) throw new BadRequestError('No active company selected');

    const allowed = await PermissionModel.userHasPermission(
      req.auth.user.id,
      companyId,
      permissionCode,
    );
    if (!allowed) throw new ForbiddenError();

    return next();
  };
}
