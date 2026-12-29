import crypto from 'node:crypto';
import env from '../config/env.js';
import { AppError } from './errors.js';

// Format stored in VARBINARY: [12-byte IV][16-byte GCM tag][ciphertext]
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function getKey() {
  if (!env.MFA_ENCRYPTION_KEY) {
    throw new AppError('Encryption key is not configured', 500, { code: 'CONFIGURATION_ERROR' });
  }
  const key = Buffer.from(env.MFA_ENCRYPTION_KEY, 'base64');
  if (key.length !== 32) {
    throw new AppError('Encryption key must be 32 bytes, base64 encoded', 500, {
      code: 'CONFIGURATION_ERROR',
    });
  }
  return key;
}

export function encryptSecret(plaintext) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}

export function decryptSecret(payload) {
  const buffer = Buffer.from(payload);
  if (buffer.length <= IV_LENGTH + TAG_LENGTH) {
    throw new AppError('Stored secret is invalid', 500, { code: 'DECRYPTION_ERROR' });
  }
  const iv = buffer.subarray(0, IV_LENGTH);
  const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const data = buffer.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
