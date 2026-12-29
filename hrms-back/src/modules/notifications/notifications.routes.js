import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import * as service from './notifications.service.js';

const router = express.Router();

const listQuerySchema = z.object({
  notification_type: z.string().trim().max(50).optional(),
  unread_only: z.enum(['true', 'false']).optional(),
  include_dismissed: z.enum(['true', 'false']).optional(),
});

router.get('/notifications', sessionAuth, async (req, res) => {
  const query = listQuerySchema.parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await service.listForUser(
    req.auth.session.company_id,
    req.auth.user.id,
    {
      page,
      pageSize,
      notificationType: query.notification_type,
      unreadOnly: query.unread_only === 'true',
      includeDismissed: query.include_dismissed === 'true',
    },
  );
  return sendSuccess(res, {
    message: 'Notifications retrieved successfully',
    data: result.data,
    meta: result.pagination,
  });
});

router.get('/notifications/unread-count', sessionAuth, async (req, res) => {
  const count = await service.getUnreadCount(req.auth.session.company_id, req.auth.user.id);
  return sendSuccess(res, { message: 'Unread notification count retrieved successfully', data: { unread: count } });
});

router.post('/notifications/read-all', sessionAuth, async (req, res) => {
  const data = await service.markAllRead(req.auth.session.company_id, req.auth.user.id);
  return sendSuccess(res, { message: 'All notifications marked as read', data });
});

router.post('/notifications/:publicId/read', sessionAuth, async (req, res) => {
  const data = await service.markRead(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user.id,
  );
  return sendSuccess(res, { message: 'Notification marked as read', data });
});

router.post('/notifications/:publicId/dismiss', sessionAuth, async (req, res) => {
  const data = await service.dismiss(
    req.auth.session.company_id,
    req.params.publicId,
    req.auth.user.id,
  );
  return sendSuccess(res, { message: 'Notification dismissed', data });
});

export default router;
