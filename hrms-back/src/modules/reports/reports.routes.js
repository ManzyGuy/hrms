import express from 'express';
import { z } from 'zod';
import { sessionAuth } from '../../middleware/sessionAuth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { sendSuccess } from '../../utils/response.js';
import { parsePagination } from '../../utils/pagination.js';
import { getWorkforceReport, getLeaveReport, getLeaveBalanceReport } from './reports.service.js';

const router = express.Router();

const canViewWorkforce = [sessionAuth, requirePermission('reports.workforce')];
const canViewLeave = [sessionAuth, requirePermission('reports.leave')];

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date');

const querySchema = z.object({
  branch_public_id: z.string().uuid().optional(),
  department_public_id: z.string().uuid().optional(),
});

const leaveReportQuerySchema = querySchema.extend({
  leave_type_public_id: z.string().uuid().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
});

async function handleWorkforce(req, res) {
  const query = querySchema.parse(req.query);
  const data = await getWorkforceReport(req.auth.session.company_id, query);
  return sendSuccess(res, { message: 'Workforce report retrieved successfully', data });
}

router.get('/reports/workforce', canViewWorkforce, handleWorkforce);
router.get('/reports/workforce/headcount', canViewWorkforce, handleWorkforce);

router.get('/reports/leave', canViewLeave, async (req, res) => {
  const query = leaveReportQuerySchema.parse(req.query);
  const data = await getLeaveReport(req.auth.session.company_id, query);
  return sendSuccess(res, { message: 'Leave report retrieved successfully', data });
});

router.get('/reports/leave/balances', canViewLeave, async (req, res) => {
  const query = leaveReportQuerySchema.omit({ from: true, to: true }).parse(req.query);
  const { page, pageSize } = parsePagination(req.query);
  const result = await getLeaveBalanceReport(req.auth.session.company_id, {
    ...query,
    page,
    pageSize,
  });
  return sendSuccess(res, {
    message: 'Leave balance report retrieved successfully',
    data: { generated_at: result.generated_at, rows: result.data },
    meta: result.pagination,
  });
});

export default router;
