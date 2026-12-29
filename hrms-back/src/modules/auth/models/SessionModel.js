import crypto from 'node:crypto';
import knex from '../../../database/knex.js';
import { hashOpaqueToken } from '../../../utils/security.js';

class SessionModel {
  async create(
    { userId, companyId = null, ipAddress, userAgent, expiresAt, mfaVerifiedAt = null },
    db = knex,
  ) {
    const token = crypto.randomBytes(32).toString('base64url');
    const publicId = crypto.randomUUID();
    const [id] = await db('user_sessions').insert({
      public_id: publicId,
      user_id: userId,
      company_id: companyId,
      session_hash: hashOpaqueToken(token),
      ip_address: ipAddress,
      user_agent: userAgent || null,
      expires_at: expiresAt,
      last_activity_at: db.fn.now(),
      mfa_verified_at: mfaVerifiedAt,
      revoked_at: null,
    });
    return { token, session: await db('user_sessions').where({ id }).first() };
  }

  async findActiveByToken(token, db = knex) {
    if (!token) return null;
    return db('user_sessions')
      .where({
        session_hash: hashOpaqueToken(token),
        revoked_at: null,
      })
      .where('expires_at', '>', db.fn.now())
      .first();
  }

  async touch(sessionId, db = knex) {
    await db('user_sessions').where({ id: sessionId }).update({ last_activity_at: db.fn.now() });
  }

  async markMfaVerified(sessionId, db = knex) {
    await db('user_sessions')
      .where({ id: sessionId })
      .update({ mfa_verified_at: db.fn.now(), last_activity_at: db.fn.now() });
  }

  async revoke(sessionId, db = knex) {
    await db('user_sessions').where({ id: sessionId }).update({ revoked_at: db.fn.now() });
  }

  async revokeAllForUser(userId, db = knex) {
    await db('user_sessions')
      .where({ user_id: userId, revoked_at: null })
      .update({ revoked_at: db.fn.now() });
  }

  async revokeForUserCompany(userId, companyId, db = knex) {
    await db('user_sessions')
      .where({ user_id: userId, company_id: companyId, revoked_at: null })
      .update({ revoked_at: db.fn.now() });
  }
}

export default new SessionModel();
