import crypto from 'node:crypto';
import env from '../../config/env.js';
import knex from '../../database/knex.js';
import MfaModel from './models/MfaModel.js';
import { encryptSecret, decryptSecret } from '../../utils/encryption.js';
import { generateTotpSecret, verifyTotp, buildOtpAuthUri } from '../../utils/totp.js';
import { hashOpaqueToken } from '../../utils/security.js';
import { BadRequestError, ConflictError, UnauthorizedError } from '../../utils/errors.js';

const PRIVILEGED_ROLE_CODES = ['SYSTEM_ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN'];
const RECOVERY_CODE_COUNT = 8;

function normalizeRecoveryCode(code) {
  return String(code).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function generateRecoveryCodes() {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

/**
 * MFA is required for System, HR and Payroll Administrators (FR-AUTH-008),
 * for platform administrators, and for any user who has enrolled a factor.
 */
export async function userRequiresMfa(user) {
  if (user.is_platform_admin) return true;

  const privileged = await knex('membership_roles')
    .join('roles', function () {
      this.on('membership_roles.role_id', 'roles.id')
        .andOn('membership_roles.company_id', 'roles.company_id');
    })
    .join('company_memberships', function () {
      this.on('company_memberships.id', 'membership_roles.membership_id')
        .andOn('company_memberships.company_id', 'membership_roles.company_id');
    })
    .where('company_memberships.user_id', user.id)
    .where('roles.is_active', true)
    .whereIn('roles.code', PRIVILEGED_ROLE_CODES)
    .first();

  if (privileged) return true;

  const factor = await MfaModel.findVerifiedFactor(user.id);
  return !!factor;
}

export async function hasVerifiedFactor(userId) {
  return !!(await MfaModel.findVerifiedFactor(userId));
}

export async function setupMfa(user) {
  const verified = await MfaModel.findVerifiedFactor(user.id);
  if (verified) throw new ConflictError('MFA is already enabled for this account');

  const secret = generateTotpSecret();
  const secretEncrypted = encryptSecret(secret);

  await MfaModel.saveFactor(user.id, {
    secretEncrypted,
    keyId: env.MFA_ENCRYPTION_KEY_ID,
  });

  return {
    secret,
    otpauth_uri: buildOtpAuthUri({
      issuer: env.MFA_ISSUER,
      label: user.email,
      secret,
    }),
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
  };
}

export async function enableMfa(user, code) {
  const factor = await MfaModel.findFactorByUser(user.id);
  if (!factor) throw new BadRequestError('Start MFA setup before enabling it');
  if (factor.is_verified) throw new ConflictError('MFA is already enabled for this account');

  const secret = decryptSecret(factor.secret_encrypted);
  if (!verifyTotp(secret, code)) {
    throw new BadRequestError('Invalid verification code');
  }

  await MfaModel.markVerified(user.id);

  const recoveryCodes = generateRecoveryCodes();
  const hashes = recoveryCodes.map((recoveryCode) =>
    hashOpaqueToken(normalizeRecoveryCode(recoveryCode)),
  );
  await MfaModel.replaceRecoveryCodes(user.id, hashes);

  return { recovery_codes: recoveryCodes };
}

export async function verifyMfa(user, { code, recovery_code: recoveryCode } = {}) {
  const factor = await MfaModel.findVerifiedFactor(user.id);
  if (!factor) throw new BadRequestError('MFA is not enabled for this account');

  if (recoveryCode) {
    const hash = hashOpaqueToken(normalizeRecoveryCode(recoveryCode));
    const record = await MfaModel.findUnusedRecoveryCode(user.id, hash);
    if (!record) throw new UnauthorizedError('Invalid verification code');
    await MfaModel.markRecoveryCodeUsed(record.id);
    return { used_recovery_code: true };
  }

  if (!code) throw new BadRequestError('A verification code is required');

  const secret = decryptSecret(factor.secret_encrypted);
  if (!verifyTotp(secret, code)) {
    throw new UnauthorizedError('Invalid verification code');
  }

  return { used_recovery_code: false };
}
