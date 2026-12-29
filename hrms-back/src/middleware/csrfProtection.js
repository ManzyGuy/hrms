import env from '../config/env.js';
import { ForbiddenError } from '../utils/errors.js';
import { safeEqual } from '../utils/security.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function csrfProtection(req, _res, next) {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return next();

  const cookieToken = req.cookies?.[env.CSRF_COOKIE_NAME];
  const headerToken = req.get('x-csrf-token');
  if (!safeEqual(cookieToken, headerToken)) {
    throw new ForbiddenError('Invalid CSRF token');
  }
  return next();
}
