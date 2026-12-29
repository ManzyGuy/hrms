import crypto from 'node:crypto';
import env from '../config/env.js';
import { AppError } from './errors.js';

// Format stored in VARBINARY: [12-byte IV][16-byte GCM tag][ciphertext]
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

let encryptionKeyCache = null;
let indexKeyCache = null;

function decodeKey(value, label) {
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32) {
    throw new AppError(`${label} must be 32 bytes, base64 encoded`, 500, {
      code: 'CONFIGURATION_ERROR',
    });
  }
  return key;
}

/**
 * Field keys come from FIELD_ENCRYPTION_KEY / FIELD_INDEX_KEY.
 * In development only, missing keys are derived from MFA_ENCRYPTION_KEY so the
 * local stack works without extra secrets. Production requires explicit keys.
 */
function resolveKey(explicit, label, cacheName) {
  if (cacheName === 'encryption' && encryptionKeyCache) return encryptionKeyCache;
  if (cacheName === 'index' && indexKeyCache) return indexKeyCache;

  let key;
  if (explicit) {
    key = decodeKey(explicit, label);
  } else {
    if (!env.MFA_ENCRYPTION_KEY) {
      throw new AppError('Field encryption key is not configured', 500, {
        code: 'CONFIGURATION_ERROR',
      });
    }
    const baseKey = decodeKey(env.MFA_ENCRYPTION_KEY, 'MFA_ENCRYPTION_KEY');
    key = Buffer.from(crypto.hkdfSync('sha256', baseKey, Buffer.alloc(0), label, 32));
  }

  if (cacheName === 'encryption') encryptionKeyCache = key;
  else indexKeyCache = key;
  return key;
}

function getEncryptionKey() {
  return resolveKey(
    env.FIELD_ENCRYPTION_KEY,
    'kfc-hrms:field-encryption:v1',
    'encryption',
  );
}

function getIndexKey() {
  return resolveKey(env.FIELD_INDEX_KEY, 'kfc-hrms:field-index:v1', 'index');
}

export function getFieldKeyId() {
  return env.FIELD_ENCRYPTION_KEY_ID || env.MFA_ENCRYPTION_KEY_ID || 'v1';
}

export function encryptField(plaintext) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}

export function decryptField(payload) {
  const buffer = Buffer.from(payload);
  if (buffer.length <= IV_LENGTH + TAG_LENGTH) {
    throw new AppError('Stored encrypted value is invalid', 500, { code: 'DECRYPTION_ERROR' });
  }
  const iv = buffer.subarray(0, IV_LENGTH);
  const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const data = buffer.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/**
 * Keyed hash (HMAC-SHA-256) for exact-match lookup and uniqueness of an
 * encrypted field. Use a different field name per attribute so values cannot
 * be correlated across fields.
 */
export function blindIndex(fieldName, value) {
  const normalized = `${fieldName}:${String(value).trim().toUpperCase()}`;
  return crypto.createHmac('sha256', getIndexKey()).update(normalized).digest('hex');
}
