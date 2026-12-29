import crypto from 'node:crypto';
import knex from '../../../database/knex.js';

class MfaModel {
  async findFactorByUser(userId, db = knex) {
    return db('user_mfa_factors')
      .where({ user_id: userId, factor_type: 'totp', is_active: true })
      .orderBy('id', 'desc')
      .first();
  }

  async findVerifiedFactor(userId, db = knex) {
    return db('user_mfa_factors')
      .where({ user_id: userId, factor_type: 'totp', is_active: true, is_verified: true })
      .orderBy('id', 'desc')
      .first();
  }

  async saveFactor(userId, { secretEncrypted, keyId }, db = knex) {
    const existing = await this.findFactorByUser(userId, db);
    if (existing) {
      await db('user_mfa_factors').where({ id: existing.id }).update({
        secret_encrypted: secretEncrypted,
        encryption_key_id: keyId,
        is_verified: false,
        updated_at: db.fn.now(),
      });
      return db('user_mfa_factors').where({ id: existing.id }).first();
    }

    const [id] = await db('user_mfa_factors').insert({
      public_id: crypto.randomUUID(),
      user_id: userId,
      factor_type: 'totp',
      secret_encrypted: secretEncrypted,
      encryption_key_id: keyId,
      is_verified: false,
      is_active: true,
    });
    return db('user_mfa_factors').where({ id }).first();
  }

  async markVerified(userId, db = knex) {
    await db('user_mfa_factors')
      .where({ user_id: userId, factor_type: 'totp', is_active: true })
      .update({ is_verified: true, updated_at: db.fn.now() });
  }

  async replaceRecoveryCodes(userId, codeHashes, db = knex) {
    await db('user_mfa_recovery_codes').where({ user_id: userId }).del();
    if (codeHashes.length === 0) return;
    await db('user_mfa_recovery_codes').insert(
      codeHashes.map((codeHash) => ({
        public_id: crypto.randomUUID(),
        user_id: userId,
        code_hash: codeHash,
      })),
    );
  }

  async findUnusedRecoveryCode(userId, codeHash, db = knex) {
    return db('user_mfa_recovery_codes')
      .where({ user_id: userId, code_hash: codeHash })
      .whereNull('used_at')
      .first();
  }

  async markRecoveryCodeUsed(id, db = knex) {
    await db('user_mfa_recovery_codes').where({ id }).update({ used_at: db.fn.now() });
  }
}

export default new MfaModel();
