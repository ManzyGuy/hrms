import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import { NotFoundError } from '../../utils/errors.js';

function serializeNotification(row) {
  return {
    public_id: row.public_id,
    title: row.title,
    message: row.message,
    notification_type: row.notification_type,
    reference: row.reference_type
      ? { type: row.reference_type, public_id: row.reference_public_id ?? null }
      : null,
    is_read: row.read_at !== null && row.read_at !== undefined,
    read_at: row.read_at ?? null,
    dismissed_at: row.dismissed_at ?? null,
    created_at: row.created_at,
  };
}

/**
 * Create one notification row per recipient. Each recipient gets a
 * notification_reads row (read_at null) so messages are personal and
 * read status is tracked per user.
 */
export async function createForUsers(companyId, userIds, payload, db = knex) {
  const recipients = [...new Set((userIds || []).filter(Boolean))];
  if (recipients.length === 0) return 0;

  for (const userId of recipients) {
    // eslint-disable-next-line no-await-in-loop
    const [notificationId] = await db('notifications').insert({
      public_id: crypto.randomUUID(),
      company_id: companyId,
      title: payload.title,
      message: payload.message,
      notification_type: payload.notification_type || 'system',
      reference_type: payload.reference_type || null,
      reference_id: payload.reference_id || null,
      reference_public_id: payload.reference_public_id || null,
      is_active: true,
    });
    // eslint-disable-next-line no-await-in-loop
    await db('notification_reads').insert({
      public_id: crypto.randomUUID(),
      company_id: companyId,
      notification_id: notificationId,
      user_id: userId,
      read_at: null,
      dismissed_at: null,
      is_active: true,
    });
  }
  return recipients.length;
}

export async function notifyUser(companyId, userId, payload, db = knex) {
  return createForUsers(companyId, [userId], payload, db);
}

async function activeUserIdsForRole(companyId, roleId, db) {
  const rows = await db('membership_roles as mr')
    .join('company_memberships as cm', function () {
      this.on('mr.membership_id', 'cm.id').andOn('mr.company_id', 'cm.company_id');
    })
    .join('users as u', 'cm.user_id', 'u.id')
    .where({
      'mr.company_id': companyId,
      'mr.role_id': roleId,
      'cm.is_active': true,
      'u.is_active': true,
    })
    .select('cm.user_id');
  return rows.map((row) => row.user_id);
}

export async function notifyRoleMembersByRoleId(
  companyId,
  roleId,
  payload,
  { excludeUserId = null } = {},
  db = knex,
) {
  let ids = await activeUserIdsForRole(companyId, roleId, db);
  if (excludeUserId) ids = ids.filter((id) => id !== excludeUserId);
  return createForUsers(companyId, ids, payload, db);
}

export async function notifyRoleMembersByCode(
  companyId,
  roleCode,
  payload,
  { excludeUserId = null } = {},
  db = knex,
) {
  const role = await db('roles')
    .where({ company_id: companyId, code: roleCode, is_active: true })
    .first('id');
  if (!role) return 0;
  return notifyRoleMembersByRoleId(companyId, role.id, payload, { excludeUserId }, db);
}

function userNotificationQuery(companyId, userId) {
  return knex('notifications as n')
    .join('notification_reads as r', function () {
      this.on('r.notification_id', 'n.id').andOn('r.company_id', 'n.company_id');
    })
    .where({
      'n.company_id': companyId,
      'r.user_id': userId,
      'n.is_active': true,
      'r.is_active': true,
    });
}

export async function listForUser(
  companyId,
  userId,
  { page = 1, pageSize = 25, unreadOnly = false, notificationType, includeDismissed = false } = {},
) {
  const base = userNotificationQuery(companyId, userId);
  if (unreadOnly) base.whereNull('r.read_at');
  if (!includeDismissed) base.whereNull('r.dismissed_at');
  if (notificationType) base.where('n.notification_type', notificationType);

  const countRow = await base.clone().count('n.id as total').first();
  const total = Number(countRow.total);

  const rows = await base
    .clone()
    .select('n.*', 'r.read_at', 'r.dismissed_at')
    .orderBy('n.created_at', 'desc')
    .orderBy('n.id', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    data: rows.map(serializeNotification),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function getUnreadCount(companyId, userId) {
  const row = await userNotificationQuery(companyId, userId)
    .whereNull('r.read_at')
    .whereNull('r.dismissed_at')
    .count('n.id as total')
    .first();
  return Number(row?.total || 0);
}

async function findForUser(companyId, publicId, userId, db = knex) {
  const row = await db('notifications as n')
    .join('notification_reads as r', function () {
      this.on('r.notification_id', 'n.id').andOn('r.company_id', 'n.company_id');
    })
    .where({
      'n.company_id': companyId,
      'n.public_id': publicId,
      'r.user_id': userId,
      'n.is_active': true,
    })
    .select('n.*', 'r.id as read_id', 'r.read_at', 'r.dismissed_at')
    .first();
  if (!row) throw new NotFoundError('Notification not found');
  return row;
}

export async function markRead(companyId, publicId, userId) {
  const row = await findForUser(companyId, publicId, userId);
  if (!row.read_at) {
    await knex('notification_reads')
      .where({ company_id: companyId, id: row.read_id })
      .update({ read_at: knex.fn.now(), updated_at: knex.fn.now() });
  }
  const updated = await findForUser(companyId, publicId, userId);
  return serializeNotification(updated);
}

export async function markAllRead(companyId, userId) {
  const result = await knex('notification_reads as r')
    .join('notifications as n', function () {
      this.on('r.notification_id', 'n.id').andOn('r.company_id', 'n.company_id');
    })
    .where({
      'r.company_id': companyId,
      'r.user_id': userId,
      'n.is_active': true,
    })
    .whereNull('r.read_at')
    .update({ 'r.read_at': knex.fn.now(), 'r.updated_at': knex.fn.now() });
  return { updated: result };
}

export async function dismiss(companyId, publicId, userId) {
  const row = await findForUser(companyId, publicId, userId);
  const updates = { dismissed_at: knex.fn.now(), updated_at: knex.fn.now() };
  if (!row.read_at) updates.read_at = knex.fn.now();
  await knex('notification_reads')
    .where({ company_id: companyId, id: row.read_id })
    .update(updates);
  const updated = await findForUser(companyId, publicId, userId);
  return serializeNotification(updated);
}
