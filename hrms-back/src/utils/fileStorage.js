import fs from 'node:fs/promises';
import path from 'node:path';
import env from '../config/env.js';
import { AppError } from './errors.js';

function resolveStoragePath(storageKey) {
  const root = path.resolve(env.STORAGE_ROOT);
  const full = path.resolve(root, storageKey);
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new AppError('Invalid storage reference', 400, { code: 'BAD_REQUEST' });
  }
  return full;
}

export async function saveStoredFile(storageKey, buffer) {
  const fullPath = resolveStoragePath(storageKey);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer, { mode: 0o600 });
  return storageKey;
}

export async function readStoredFile(storageKey) {
  const fullPath = resolveStoragePath(storageKey);
  return fs.readFile(fullPath);
}

export async function deleteStoredFile(storageKey) {
  try {
    await fs.unlink(resolveStoragePath(storageKey));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
