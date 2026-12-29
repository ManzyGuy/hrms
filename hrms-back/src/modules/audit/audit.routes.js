import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import AuditLogModel from './models/AuditLogModel.js';

const router = express.Router();

const canReadAudit = [sessionAuth, requirePermission('audit.read')];

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date');

const listQuerySchema = z.object({
  action: z.string().trim().max(50).optional(),
  entity_type: z.string().trim().max(50).optional(),
  entity_public_id: z.string().uuid().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

function parseDetails(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

router.get('/audit-logs', canReadAudit, async (req, res) => {
  const query = listQuerySchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);

  const result = await AuditLogModel.listByCompany(req.auth.session.company_id, {
    page,
    pageSize,
    action: query.action,
    entityType: query.entity_type,
    entityPublicId: query.entity_public_id,
    from: query.from,
    to: query.to,
  });

  const data = result.data.map((row) => ({
    action: row.action,
    entity_type: row.entity_type,
    entity_public_id: row.entity_public_id,
    details: parseDetails(row.details),
    actor: row.actor_public_id
      ? {
          public_id: row.actor_public_id,
          first_name: row.actor_first_name,
          last_name: row.actor_last_name,
        }
      : null,
    ip_address: row.ip_address,
    created_at: row.created_at,
  }));

  return sendSuccess(res, {
    message: 'Audit logs retrieved successfully',
    data,
    meta: result.pagination,
  });
});

export default router;
