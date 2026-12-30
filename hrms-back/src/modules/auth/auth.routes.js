import crypto from 'node:crypto';
import express from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import env from '../../config/env.js';
import knex from '../../database/knex.js';
import AuditLogModel from '../audit/models/AuditLogModel.js';
import UserModel from '../users/models/UserModel.js';
import PermissionModel from '../users/models/PermissionModel.js';
import SessionModel from './models/SessionModel.js';
import { sessionAuth, sessionAuthAllowMfaPending } from '../../middleware/sessionAuth.js';
import { sendSuccess } from '../../utils/response.js';
import {
  UnauthorizedError,
  TooManyRequestsError,
  BadRequestError,
  ForbiddenError,
} from '../../utils/errors.js';
import logger from '../../utils/logger.js';
import { createOpaqueToken, hashOpaqueToken } from '../../utils/security.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import * as mfaService from './mfa.service.js';

const router = express.Router();

// Argon2id hash of a random value. Used to equalise timing for unknown emails.
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$bJRSrUA1B+L3JJsgI/+OwA$ug1VTD+xNb8DI1OgVoIqRGJLeTEOhFMa1RM3lgilAgI';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60_000;
const PASSWORD_RESET_TTL_MS = 30 * 60_000; // SDS Section 15.1

const rateWindowMs = env.AUTH_RATE_LIMIT_WINDOW_MINUTES * 60_000;
const authRateLimit = createRateLimiter({ windowMs: rateWindowMs, max: env.AUTH_RATE_LIMIT_MAX });
const loginRateLimit = createRateLimiter({
  windowMs: rateWindowMs,
  max: env.LOGIN_RATE_LIMIT_MAX,
  message: 'Too many sign-in attempts. Try again later.',
});
const mfaRateLimit = createRateLimiter({
  windowMs: rateWindowMs,
  max: env.LOGIN_RATE_LIMIT_MAX,
  message: 'Too many verification attempts. Try again later.',
});
const passwordResetRateLimit = createRateLimiter({
  windowMs: rateWindowMs,
  max: env.LOGIN_RATE_LIMIT_MAX,
  message: 'Too many password reset requests. Try again later.',
});

router.use(authRateLimit);

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(1024),
  company_public_id: z.string().uuid().optional(),
});

const companySelectSchema = z.object({
  company_public_id: z.string().uuid(),
});

const mfaCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Code must be 6 digits'),
});

const mfaVerifySchema = z
  .object({
    code: z.string().trim().regex(/^\d{6}$/).optional(),
    recovery_code: z.string().trim().min(4).max(64).optional(),
  })
  .refine((value) => value.code || value.recovery_code, {
    message: 'A verification code or recovery code is required',
  });

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(255),
});

const resetPasswordSchema = z.object({
  token: z.string().min(20).max(512),
  password: z.string().min(12).max(256),
});

function cookieOptions(extra = {}) {
  return {
    httpOnly: extra.httpOnly ?? true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    ...extra,
  };
}

function csrfCookieOptions() {
  return cookieOptions({ httpOnly: false, secure: env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
}

function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || '0.0.0.0';
}

async function audit(data, req) {
  try {
    await AuditLogModel.create({
      ...data,
      ip_address: clientIp(req),
      user_agent: req.get('user-agent') || null,
    });
  } catch (error) {
    logger.error('Failed to write authentication audit log', { errorMessage: error.message });
  }
}

function ensureCsrfCookie(req, res) {
  let token = req.cookies?.[env.CSRF_COOKIE_NAME];
  if (!token) {
    token = createOpaqueToken(32);
    res.cookie(env.CSRF_COOKIE_NAME, token, csrfCookieOptions());
  }
  return token;
}

/**
 * Create a new session and set the session and CSRF cookies. Revokes the
 * previous session (if any), so the session identifier changes at sign-in,
 * after MFA, and on company selection (SDS Section 15.1).
 */
async function issueSession(req, res, { user, companyId = null, mfaVerifiedAt = null }) {
  const expiresAt = new Date(Date.now() + env.SESSION_ABSOLUTE_HOURS * 60 * 60_000);
  const { token } = await SessionModel.create({
    userId: user.id,
    companyId,
    ipAddress: clientIp(req),
    userAgent: req.get('user-agent') || null,
    expiresAt,
    mfaVerifiedAt,
  });

  if (req.auth?.session?.id) {
    await SessionModel.revoke(req.auth.session.id);
  }

  res.cookie(env.SESSION_COOKIE_NAME, token, cookieOptions());
  const csrfToken = createOpaqueToken(32);
  res.cookie(env.CSRF_COOKIE_NAME, csrfToken, csrfCookieOptions());

  return { csrfToken };
}

function publicUser(user) {
  return {
    public_id: user.public_id,
    email: user.email,
    first_name: user.first_name,
    last_name: user.last_name,
    is_platform_admin: !!user.is_platform_admin,
  };
}

// ── CSRF ─────────────────────────────────────────────────────────────────────

router.get('/csrf', (req, res) => {
  const token = ensureCsrfCookie(req, res);
  return sendSuccess(res, { message: 'CSRF token issued', data: { csrf_token: token } });
});

// ── Sign in / out / me ───────────────────────────────────────────────────────

router.post('/login', loginRateLimit, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await UserModel.findByEmail(input.email);
  const now = Date.now();

  if (user?.locked_until && new Date(user.locked_until).getTime() > now) {
    await audit({ user_id: user.id, action: 'login_locked', entity_type: 'authentication' }, req);
    throw new TooManyRequestsError('Account is temporarily locked');
  }

  // Always run Argon2 so an unknown email takes about the same time as a wrong password.
  let passwordValid = false;
  try {
    passwordValid = await argon2.verify(
      user?.is_active ? user.password_hash : DUMMY_PASSWORD_HASH,
      input.password,
    );
  } catch {
    passwordValid = false;
  }
  if (!user?.is_active) passwordValid = false;

  if (!user || !user.is_active || !passwordValid) {
    if (user) {
      // An expired lock starts a new run of consecutive failures.
      const lockExpired = user.locked_until && new Date(user.locked_until).getTime() <= now;
      const previousAttempts = lockExpired ? 0 : (user.failed_login_attempts || 0);
      const attempts = previousAttempts + 1;
      const lockUntil =
        attempts >= MAX_FAILED_ATTEMPTS ? new Date(now + LOCK_DURATION_MS) : null;
      await knex('users').where({ id: user.id }).update({
        failed_login_attempts: attempts,
        locked_until: lockUntil,
      });
      await audit({ user_id: user.id, action: 'login_failed', entity_type: 'authentication' }, req);
    } else {
      await audit({ action: 'login_failed', entity_type: 'authentication', details: { reason: 'unknown_user' } }, req);
    }
    throw new UnauthorizedError('Invalid email or password');
  }

  let companyId = null;
  if (input.company_public_id) {
    const company = await knex('companies').where({ public_id: input.company_public_id, is_active: true }).first();
    if (!company) throw new BadRequestError('Company not found');
    const membership = await UserModel.getMembership(user.id, company.id);
    if (!membership) throw new UnauthorizedError('User is not a member of this company');
    companyId = company.id;
  } else {
    const memberships = await UserModel.getCompanyMemberships(user.id);
    if (memberships.length === 1) companyId = memberships[0].company_id;
  }

  await UserModel.updateLastLogin(user.id);

  const mfaRequired = await mfaService.userRequiresMfa(user);
  const hasFactor = await mfaService.hasVerifiedFactor(user.id);
  const { csrfToken } = await issueSession(req, res, {
    user,
    companyId,
    mfaVerifiedAt: mfaRequired ? null : new Date(),
  });

  await audit({
    user_id: user.id,
    company_id: companyId,
    action: mfaRequired ? 'login_mfa_pending' : 'login',
    entity_type: 'authentication',
  }, req);

  return sendSuccess(res, {
    message: mfaRequired ? 'Additional verification required' : 'Signed in successfully',
    data: {
      csrf_token: csrfToken,
      mfa_required: mfaRequired,
      mfa_enrollment_required: mfaRequired && !hasFactor,
      user: publicUser(user),
    },
  });
});

router.post('/company', sessionAuth, async (req, res) => {
  const input = companySelectSchema.parse(req.body);
  const company = await knex('companies')
    .where({ public_id: input.company_public_id, is_active: true })
    .first();
  if (!company) throw new BadRequestError('Company not found');

  const membership = await UserModel.getMembership(req.auth.user.id, company.id);
  if (!membership) throw new ForbiddenError('You are not a member of this company');

  const { csrfToken } = await issueSession(req, res, {
    user: req.auth.user,
    companyId: company.id,
    mfaVerifiedAt: req.auth.session.mfa_verified_at || new Date(),
  });

  await audit({
    user_id: req.auth.user.id,
    company_id: company.id,
    action: 'company_selected',
    entity_type: 'authentication',
  }, req);

  return sendSuccess(res, {
    message: 'Active company selected',
    data: {
      csrf_token: csrfToken,
      company: {
        public_id: company.public_id,
        name: company.name,
        code: company.code,
      },
    },
  });
});

router.post('/logout', sessionAuthAllowMfaPending, async (req, res) => {
  await SessionModel.revoke(req.auth.session.id);
  await audit({
    user_id: req.auth.user.id,
    company_id: req.auth.session.company_id,
    action: 'logout',
    entity_type: 'authentication',
  }, req);
  res.clearCookie(env.SESSION_COOKIE_NAME, cookieOptions());
  res.clearCookie(env.CSRF_COOKIE_NAME, csrfCookieOptions());
  return sendSuccess(res, { message: 'Signed out successfully', data: null });
});

router.get('/me', sessionAuth, async (req, res) => {
  const { user } = req.auth;
  const memberships = await UserModel.getCompanyMemberships(user.id);
  const activeCompany = req.auth.session.company_id
    ? await knex('companies').where({ id: req.auth.session.company_id }).first('public_id')
    : null;
  const permissionRows = activeCompany
    ? await PermissionModel.getUserPermissions(user.id, req.auth.session.company_id)
    : [];
  const permissions = [...new Set(permissionRows.map((row) => row.code))];
  return sendSuccess(res, {
    message: 'Current user',
    data: {
      user: publicUser(user),
      memberships: memberships.map((membership) => ({
        membership_public_id: membership.membership_public_id,
        company_public_id: membership.company_public_id,
        company_name: membership.company_name,
        company_code: membership.company_code,
        roles: membership.roles || [],
      })),
      active_company_id: activeCompany,
      permissions,
    },
  });
});

// ── MFA (FR-AUTH-008) ────────────────────────────────────────────────────────

router.post('/mfa/setup', sessionAuthAllowMfaPending, async (req, res) => {
  const data = await mfaService.setupMfa(req.auth.user);
  await audit({
    user_id: req.auth.user.id,
    company_id: req.auth.session.company_id,
    action: 'mfa_setup_started',
    entity_type: 'authentication',
  }, req);
  return sendSuccess(res, { message: 'MFA setup started', data });
});

router.post('/mfa/enable', sessionAuthAllowMfaPending, async (req, res) => {
  const input = mfaCodeSchema.parse(req.body);
  const result = await mfaService.enableMfa(req.auth.user, input.code);
  const { csrfToken } = await issueSession(req, res, {
    user: req.auth.user,
    companyId: req.auth.session.company_id,
    mfaVerifiedAt: new Date(),
  });
  await audit({
    user_id: req.auth.user.id,
    company_id: req.auth.session.company_id,
    action: 'mfa_enabled',
    entity_type: 'authentication',
  }, req);
  return sendSuccess(res, {
    message: 'MFA enabled successfully',
    data: { recovery_codes: result.recovery_codes, csrf_token: csrfToken },
  });
});

router.post('/mfa/verify', mfaRateLimit, sessionAuthAllowMfaPending, async (req, res) => {
  if (req.auth.session.mfa_verified_at) {
    throw new BadRequestError('MFA is already verified for this session');
  }
  const input = mfaVerifySchema.parse(req.body);
  const result = await mfaService.verifyMfa(req.auth.user, input);

  const { csrfToken } = await issueSession(req, res, {
    user: req.auth.user,
    companyId: req.auth.session.company_id,
    mfaVerifiedAt: new Date(),
  });

  await audit({
    user_id: req.auth.user.id,
    company_id: req.auth.session.company_id,
    action: result.used_recovery_code ? 'mfa_recovery_code_used' : 'mfa_verified',
    entity_type: 'authentication',
  }, req);

  return sendSuccess(res, {
    message: 'Verification successful',
    data: { csrf_token: csrfToken, user: publicUser(req.auth.user) },
  });
});

// ── Password reset (FR-AUTH-003) ─────────────────────────────────────────────

router.post('/forgot-password', passwordResetRateLimit, async (req, res) => {
  const input = forgotPasswordSchema.parse(req.body);
  const user = await UserModel.findByEmail(input.email);
  let rawToken = null;

  if (user && user.is_active) {
    rawToken = createOpaqueToken(32);
    await knex('password_reset_tokens').insert({
      public_id: crypto.randomUUID(),
      user_id: user.id,
      token_hash: hashOpaqueToken(rawToken),
      expires_at: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
    });
    await audit({
      user_id: user.id,
      action: 'password_reset_requested',
      entity_type: 'authentication',
    }, req);
    // No email delivery channel is configured yet (Phase 2 decision).
    logger.warn('Password reset token created, but no delivery channel is configured', {
      userId: user.id,
    });
  } else {
    await audit({
      action: 'password_reset_requested',
      entity_type: 'authentication',
      details: { reason: 'unknown_or_inactive_user' },
    }, req);
  }

  const data = {};
  if (rawToken && env.PASSWORD_RESET_TOKEN_IN_RESPONSE) {
    data.reset_token = rawToken;
  }

  return sendSuccess(res, {
    message: 'If the email exists, password reset instructions have been sent',
    data,
  });
});

router.post('/reset-password', passwordResetRateLimit, async (req, res) => {
  const input = resetPasswordSchema.parse(req.body);
  const tokenHash = hashOpaqueToken(input.token);

  const record = await knex('password_reset_tokens')
    .where({ token_hash: tokenHash })
    .whereNull('used_at')
    .where('expires_at', '>', knex.fn.now())
    .first();
  if (!record) throw new BadRequestError('Invalid or expired reset token');

  const user = await UserModel.findById(record.user_id);
  if (!user || !user.is_active) throw new BadRequestError('Invalid or expired reset token');

  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });

  await knex.transaction(async (trx) => {
    await UserModel.updatePassword(user.id, passwordHash, trx);
    await trx('password_reset_tokens')
      .where({ user_id: user.id, used_at: null })
      .update({ used_at: trx.fn.now() });
    // SDS Section 15.1: revoke all sessions after a password reset.
    await SessionModel.revokeAllForUser(user.id, trx);
  });

  await audit({
    user_id: user.id,
    action: 'password_reset_completed',
    entity_type: 'authentication',
  }, req);

  return sendSuccess(res, {
    message: 'Password has been reset. Sign in with your new password.',
    data: null,
  });
});

export default router;
