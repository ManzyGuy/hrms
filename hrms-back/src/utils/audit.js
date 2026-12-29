import AuditLogModel from '../modules/audit/models/AuditLogModel.js';
import logger from './logger.js';

/**
 * Write an audit record for an HTTP request. Never throws: an audit failure
 * must not break the request, but it is logged.
 */
export async function writeAudit(
  req,
  { action, entityType, entityPublicId = null, details = null, companyId, userId },
) {
  try {
    await AuditLogModel.create({
      company_id: companyId !== undefined ? companyId : req.auth?.session?.company_id || null,
      user_id: userId !== undefined ? userId : req.auth?.user?.id || null,
      action,
      entity_type: entityType,
      entity_public_id: entityPublicId,
      details,
      ip_address: req.ip || req.socket?.remoteAddress || null,
      user_agent: req.get('user-agent') || null,
    });
  } catch (error) {
    logger.error('Failed to write audit log', { action, errorMessage: error.message });
  }
}
