import crypto from 'node:crypto';
import knex from '../../database/knex.js';
import { createForUsers } from '../notifications/notifications.service.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';

const TARGET_TABLES = {
  branch: 'branches',
  department: 'departments',
  designation: 'designations',
  employment_type: 'employment_types',
};

const TARGET_TYPES = ['all', 'branch', 'department', 'designation', 'employment_type', 'user'];

function toDbDateTime(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new BadRequestError('Invalid date/time value');
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

async function resolveTargetPublicIds(companyId, audienceRows, db = knex) {
  const result = [];
  for (const row of audienceRows) {
    let target = null;
    if (row.target_type === 'all') {
      target = null;
    } else if (row.target_type === 'user') {
      // eslint-disable-next-line no-await-in-loop
      const user = await db('users').where({ id: row.target_id }).first('public_id');
      target = user ? { public_id: user.public_id } : null;
    } else {
      const table = TARGET_TABLES[row.target_type];
      if (table) {
        // eslint-disable-next-line no-await-in-loop
        const record = await db(table)
          .where({ company_id: companyId, id: row.target_id })
          .first('public_id', 'name');
        target = record ? { public_id: record.public_id, name: record.name } : null;
      }
    }
    result.push({ target_type: row.target_type, target });
  }
  return result;
}

async function getAudiencesFor(companyId, announcementIds, db = knex) {
  if (announcementIds.length === 0) return new Map();
  const rows = await db('announcement_audiences')
    .where({ company_id: companyId })
    .whereIn('announcement_id', announcementIds)
    .orderBy('id', 'asc');
  const byAnnouncement = new Map();
  for (const row of rows) {
    if (!byAnnouncement.has(row.announcement_id)) byAnnouncement.set(row.announcement_id, []);
    byAnnouncement.get(row.announcement_id).push(row);
  }
  const serialized = new Map();
  for (const [announcementId, list] of byAnnouncement.entries()) {
    // eslint-disable-next-line no-await-in-loop
    serialized.set(announcementId, await resolveTargetPublicIds(companyId, list, db));
  }
  return serialized;
}

function isLive(row) {
  if (row.status !== 'published' || !row.is_active) return false;
  const now = Date.now();
  const publishAt = new Date(row.publish_at).getTime();
  if (publishAt > now) return false;
  if (row.expires_at && new Date(row.expires_at).getTime() < now) return false;
  return true;
}

function serializeAnnouncement(row, audiences = []) {
  return {
    public_id: row.public_id,
    title: row.title,
    content: row.content,
    summary: row.summary ?? null,
    status: row.status,
    is_pinned: !!row.is_pinned,
    is_live: isLive(row),
    publish_at: row.publish_at,
    expires_at: row.expires_at ?? null,
    published_by: row.publisher_public_id
      ? {
          public_id: row.publisher_public_id,
          first_name: row.publisher_first_name,
          last_name: row.publisher_last_name,
        }
      : null,
    audiences,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function resolveAudienceInput(companyId, rules, db = knex) {
  if (!rules || rules.length === 0) return [{ target_type: 'all', target_id: null }];
  for (const rule of rules) {
    if (!TARGET_TYPES.includes(rule.target_type)) throw new BadRequestError('Invalid audience target type');
  }
  if (rules.some((rule) => rule.target_type === 'all')) {
    return [{ target_type: 'all', target_id: null }];
  }

  const seen = new Set();
  const prepared = [];
  for (const rule of rules) {
    let targetId;
    if (rule.target_type === 'user') {
      // eslint-disable-next-line no-await-in-loop
      const row = await db('company_memberships as cm')
        .join('users as u', 'cm.user_id', 'u.id')
        .where({
          'cm.company_id': companyId,
          'cm.is_active': true,
          'u.public_id': rule.target_public_id,
          'u.is_active': true,
        })
        .first('u.id');
      if (!row) throw new BadRequestError('Audience user not found in the active company');
      targetId = row.id;
    } else {
      const table = TARGET_TABLES[rule.target_type];
      // eslint-disable-next-line no-await-in-loop
      const row = await db(table)
        .where({ company_id: companyId, public_id: rule.target_public_id, is_active: true })
        .first('id');
      if (!row) throw new BadRequestError('Audience target not found in the active company');
      targetId = row.id;
    }
    const key = `${rule.target_type}:${targetId}`;
    if (!seen.has(key)) {
      seen.add(key);
      prepared.push({ target_type: rule.target_type, target_id: targetId });
    }
  }
  return prepared;
}

async function resolveAudienceUserIds(companyId, audienceRows, db = knex) {
  const ids = new Set();
  for (const audience of audienceRows) {
    let rows = [];
    if (audience.target_type === 'all') {
      // eslint-disable-next-line no-await-in-loop
      rows = await db('company_memberships as cm')
        .join('users as u', 'cm.user_id', 'u.id')
        .where({ 'cm.company_id': companyId, 'cm.is_active': true, 'u.is_active': true })
        .select('cm.user_id');
    } else if (audience.target_type === 'user') {
      // eslint-disable-next-line no-await-in-loop
      rows = await db('company_memberships as cm')
        .join('users as u', 'cm.user_id', 'u.id')
        .where({
          'cm.company_id': companyId,
          'cm.user_id': audience.target_id,
          'cm.is_active': true,
          'u.is_active': true,
        })
        .select('cm.user_id');
    } else if (audience.target_type === 'employment_type') {
      // eslint-disable-next-line no-await-in-loop
      rows = await db('employee_accounts as ea')
        .join('employment_records as er', function () {
          this.on('ea.employee_id', 'er.employee_id').andOn('ea.company_id', 'er.company_id');
        })
        .join('company_memberships as cm', function () {
          this.on('ea.user_id', 'cm.user_id').andOn('ea.company_id', 'cm.company_id');
        })
        .join('users as u', 'cm.user_id', 'u.id')
        .where({
          'ea.company_id': companyId,
          'er.is_active': true,
          'er.employment_type_id': audience.target_id,
          'cm.is_active': true,
          'u.is_active': true,
        })
        .where(function () {
          this.whereNull('er.end_date').orWhere('er.end_date', '>=', db.fn.now());
        })
        .select('cm.user_id');
    } else {
      const column = {
        branch: 'branch_id',
        department: 'department_id',
        designation: 'designation_id',
      }[audience.target_type];
      // eslint-disable-next-line no-await-in-loop
      rows = await db('employee_accounts as ea')
        .join('employee_assignments as a', function () {
          this.on('ea.employee_id', 'a.employee_id').andOn('ea.company_id', 'a.company_id');
        })
        .join('company_memberships as cm', function () {
          this.on('ea.user_id', 'cm.user_id').andOn('ea.company_id', 'cm.company_id');
        })
        .join('users as u', 'cm.user_id', 'u.id')
        .where({
          'ea.company_id': companyId,
          [`a.${column}`]: audience.target_id,
          'a.is_primary': true,
          'a.is_active': true,
          'cm.is_active': true,
          'u.is_active': true,
        })
        .whereNull('a.effective_to')
        .select('cm.user_id');
    }
    for (const row of rows) ids.add(row.user_id);
  }
  return [...ids];
}

async function notifyAudience(companyId, announcement, db = knex) {
  const audiences = await db('announcement_audiences')
    .where({ company_id: companyId, announcement_id: announcement.id });
  const userIds = await resolveAudienceUserIds(companyId, audiences, db);
  if (userIds.length === 0) return 0;

  const existing = await db('notifications as n')
    .join('notification_reads as r', function () {
      this.on('r.notification_id', 'n.id').andOn('r.company_id', 'n.company_id');
    })
    .where({
      'n.company_id': companyId,
      'n.reference_type': 'announcement',
      'n.reference_id': announcement.id,
    })
    .select('r.user_id');
  const already = new Set(existing.map((row) => row.user_id));
  const recipients = userIds.filter((id) => !already.has(id));
  const summary = announcement.summary || String(announcement.content).slice(0, 280);
  return createForUsers(
    companyId,
    recipients,
    {
      title: `Announcement: ${announcement.title}`,
      message: summary,
      notification_type: 'announcement',
      reference_type: 'announcement',
      reference_id: announcement.id,
      reference_public_id: announcement.public_id,
    },
    db,
  );
}

async function loadAnnouncement(companyId, publicId, db = knex) {
  const row = await db('announcements as a')
    .join('users as u', 'a.published_by_user_id', 'u.id')
    .where({ 'a.company_id': companyId, 'a.public_id': publicId })
    .select(
      'a.*',
      'u.public_id as publisher_public_id',
      'u.first_name as publisher_first_name',
      'u.last_name as publisher_last_name',
    )
    .first();
  if (!row) throw new NotFoundError('Announcement not found');
  return row;
}

export async function listAnnouncements(
  companyId,
  { page = 1, pageSize = 25, status, search },
  { canManage = false } = {},
) {
  const query = knex('announcements as a')
    .join('users as u', 'a.published_by_user_id', 'u.id')
    .where({ 'a.company_id': companyId, 'a.is_active': true })
    .select(
      'a.*',
      'u.public_id as publisher_public_id',
      'u.first_name as publisher_first_name',
      'u.last_name as publisher_last_name',
    );

  if (canManage) {
    if (status) query.where('a.status', status);
  } else {
    query.where('a.status', 'published');
    query.where('a.publish_at', '<=', knex.fn.now());
    query.andWhere(function () {
      this.whereNull('a.expires_at').orWhere('a.expires_at', '>=', knex.fn.now());
    });
  }
  if (search) {
    const like = `%${search}%`;
    query.andWhere(function () {
      this.where('a.title', 'like', like).orWhere('a.summary', 'like', like);
    });
  }

  const countRow = await query.clone().clearSelect().clearOrder().count('a.id as total').first();
  const total = Number(countRow.total);

  const rows = await query
    .orderBy('a.is_pinned', 'desc')
    .orderBy('a.publish_at', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const audiences = await getAudiencesFor(companyId, rows.map((row) => row.id));
  return {
    data: rows.map((row) => serializeAnnouncement(row, audiences.get(row.id) || [])),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function getAnnouncement(companyId, publicId, { canManage = false } = {}) {
  const row = await loadAnnouncement(companyId, publicId);
  if (!canManage && !isLive(row)) throw new NotFoundError('Announcement not found');
  const audiences = await getAudiencesFor(companyId, [row.id]);
  return serializeAnnouncement(row, audiences.get(row.id) || []);
}

export async function createAnnouncement(companyId, actorUser, data) {
  const status = data.status || 'draft';
  if (status !== 'draft' && status !== 'published') {
    throw new BadRequestError('Status must be draft or published on create');
  }
  const publishAt = toDbDateTime(data.publish_at || new Date());
  const expiresAt = toDbDateTime(data.expires_at);
  if (expiresAt && expiresAt < publishAt) {
    throw new BadRequestError('Expiry date must be after the publication date');
  }

  const publicId = await knex.transaction(async (trx) => {
    const audiences = await resolveAudienceInput(companyId, data.audiences, trx);
    const newPublicId = crypto.randomUUID();
    const [announcementId] = await trx('announcements').insert({
      public_id: newPublicId,
      company_id: companyId,
      title: data.title,
      content: data.content,
      summary: data.summary ?? null,
      published_by_user_id: actorUser.id,
      publish_at: publishAt,
      expires_at: expiresAt,
      is_pinned: data.is_pinned ?? false,
      status,
      is_active: true,
    });
    for (const audience of audiences) {
      // eslint-disable-next-line no-await-in-loop
      await trx('announcement_audiences').insert({
        public_id: crypto.randomUUID(),
        company_id: companyId,
        announcement_id: announcementId,
        target_type: audience.target_type,
        target_id: audience.target_id,
        is_active: true,
      });
    }
    if (status === 'published') {
      const row = await trx('announcements').where({ company_id: companyId, id: announcementId }).first();
      await notifyAudience(companyId, row, trx);
    }
    return newPublicId;
  });

  return getAnnouncement(companyId, publicId, { canManage: true });
}

export async function updateAnnouncement(companyId, publicId, data) {
  const existing = await knex('announcements')
    .where({ company_id: companyId, public_id: publicId, is_active: true })
    .first();
  if (!existing) throw new NotFoundError('Announcement not found');

  const payload = {};
  if (data.title !== undefined) payload.title = data.title;
  if (data.content !== undefined) payload.content = data.content;
  if (data.summary !== undefined) payload.summary = data.summary;
  if (data.is_pinned !== undefined) payload.is_pinned = data.is_pinned;
  if (data.status !== undefined) payload.status = data.status;
  if (data.publish_at !== undefined) payload.publish_at = toDbDateTime(data.publish_at);
  if (data.expires_at !== undefined) payload.expires_at = toDbDateTime(data.expires_at);

  const finalPublish = payload.publish_at ?? existing.publish_at;
  const finalExpires = payload.expires_at !== undefined ? payload.expires_at : existing.expires_at;
  if (finalExpires && new Date(finalExpires).getTime() < new Date(finalPublish).getTime()) {
    throw new BadRequestError('Expiry date must be after the publication date');
  }

  await knex.transaction(async (trx) => {
    if (Object.keys(payload).length > 0) {
      await trx('announcements')
        .where({ company_id: companyId, id: existing.id })
        .update({ ...payload, updated_at: trx.fn.now() });
    }
    if (data.audiences !== undefined) {
      const audiences = await resolveAudienceInput(companyId, data.audiences, trx);
      await trx('announcement_audiences').where({ company_id: companyId, announcement_id: existing.id }).del();
      for (const audience of audiences) {
        // eslint-disable-next-line no-await-in-loop
        await trx('announcement_audiences').insert({
          public_id: crypto.randomUUID(),
          company_id: companyId,
          announcement_id: existing.id,
          target_type: audience.target_type,
          target_id: audience.target_id,
          is_active: true,
        });
      }
    }
    const updated = await trx('announcements').where({ company_id: companyId, id: existing.id }).first();
    if (updated.status === 'published') {
      await notifyAudience(companyId, updated, trx);
    }
  });

  return getAnnouncement(companyId, publicId, { canManage: true });
}

export async function publishAnnouncement(companyId, publicId) {
  const existing = await knex('announcements')
    .where({ company_id: companyId, public_id: publicId, is_active: true })
    .forUpdate()
    .first();
  if (!existing) throw new NotFoundError('Announcement not found');
  if (existing.status === 'published') throw new ConflictError('Announcement is already published');
  if (existing.status === 'archived') throw new BadRequestError('Archived announcements cannot be published');

  const now = new Date();
  const nowDb = toDbDateTime(now);
  const publishAt =
    existing.publish_at && new Date(existing.publish_at).getTime() > now.getTime()
      ? existing.publish_at
      : nowDb;
  if (existing.expires_at && new Date(existing.expires_at).getTime() < now.getTime()) {
    throw new BadRequestError('Announcement expiry date is in the past; update it before publishing');
  }

  await knex.transaction(async (trx) => {
    await trx('announcements')
      .where({ company_id: companyId, id: existing.id })
      .update({ status: 'published', publish_at: publishAt, updated_at: trx.fn.now() });
    const updated = await trx('announcements').where({ company_id: companyId, id: existing.id }).first();
    await notifyAudience(companyId, updated, trx);
  });

  return getAnnouncement(companyId, publicId, { canManage: true });
}

export async function archiveAnnouncement(companyId, publicId) {
  const existing = await knex('announcements')
    .where({ company_id: companyId, public_id: publicId, is_active: true })
    .first();
  if (!existing) throw new NotFoundError('Announcement not found');
  if (existing.status === 'archived') return getAnnouncement(companyId, publicId, { canManage: true });

  await knex('announcements')
    .where({ company_id: companyId, id: existing.id })
    .update({ status: 'archived', updated_at: knex.fn.now() });
  return getAnnouncement(companyId, publicId, { canManage: true });
}

export async function listPublishedForUser(companyId, userId, { page = 1, pageSize = 25 } = {}) {
  const now = knex.fn.now();
  const base = knex('announcements as a')
    .join('users as u', 'a.published_by_user_id', 'u.id')
    .where({ 'a.company_id': companyId, 'a.is_active': true, 'a.status': 'published' })
    .where('a.publish_at', '<=', now)
    .andWhere(function () {
      this.whereNull('a.expires_at').orWhere('a.expires_at', '>=', now);
    })
    .whereExists(function () {
      this.select(knex.raw(1))
        .from('announcement_audiences as aa')
        .where('aa.company_id', companyId)
        .whereRaw('aa.announcement_id = a.id')
        .andWhere(function () {
          this.where('aa.target_type', 'all')
            .orWhere(function () {
              this.where('aa.target_type', 'user').where('aa.target_id', userId);
            })
            .orWhere(function () {
              this.whereIn('aa.target_type', ['branch', 'department', 'designation']).whereExists(function () {
                this.select(knex.raw(1))
                  .from('employee_accounts as ea')
                  .join('employee_assignments as asg', function () {
                    this.on('ea.employee_id', 'asg.employee_id').andOn('ea.company_id', 'asg.company_id');
                  })
                  .where('ea.company_id', companyId)
                  .where('ea.user_id', userId)
                  .where('asg.is_primary', true)
                  .where('asg.is_active', true)
                  .whereNull('asg.effective_to')
                  .whereRaw(
                    "aa.target_id = CASE aa.target_type WHEN 'branch' THEN asg.branch_id WHEN 'department' THEN asg.department_id ELSE asg.designation_id END",
                  );
              });
            })
            .orWhere(function () {
              this.where('aa.target_type', 'employment_type').whereExists(function () {
                this.select(knex.raw(1))
                  .from('employee_accounts as ea')
                  .join('employment_records as er', function () {
                    this.on('ea.employee_id', 'er.employee_id').andOn('ea.company_id', 'er.company_id');
                  })
                  .where('ea.company_id', companyId)
                  .where('ea.user_id', userId)
                  .where('er.is_active', true)
                  .whereRaw('er.employment_type_id = aa.target_id')
                  .andWhere(function () {
                    this.whereNull('er.end_date').orWhere('er.end_date', '>=', knex.fn.now());
                  });
              });
            });
        });
    });

  const countRow = await base.clone().count('a.id as total').first();
  const total = Number(countRow.total);

  const rows = await base
    .clone()
    .select(
      'a.*',
      'u.public_id as publisher_public_id',
      'u.first_name as publisher_first_name',
      'u.last_name as publisher_last_name',
      knex.raw(
        `EXISTS (
          SELECT 1 FROM notifications n
          JOIN notification_reads r ON r.notification_id = n.id AND r.company_id = n.company_id
          WHERE n.company_id = a.company_id
            AND n.reference_type = 'announcement'
            AND n.reference_id = a.id
            AND r.user_id = ?
            AND r.read_at IS NOT NULL
        ) as is_read`,
        [userId],
      ),
    )
    .orderBy('a.is_pinned', 'desc')
    .orderBy('a.publish_at', 'desc')
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    data: rows.map((row) => ({ ...serializeAnnouncement(row, []), is_read: !!Number(row.is_read) })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}
