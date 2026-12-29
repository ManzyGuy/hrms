import { registerEntityHandler } from '../approvals/approvals.service.js';
import * as service from './lifecycle.service.js';

registerEntityHandler('employment_change', {
  async getEntityPublicId(companyId, entityId, db) {
    return service.getEntityPublicIdForEmploymentChange(companyId, entityId);
  },
  async onApproved(companyId, entityId, context, trx) {
    await service.applyEmploymentChange(companyId, entityId, context, trx);
  },
  async onCancelled(companyId, entityId, context, trx) {
    // no-op; keep record
  },
});

registerEntityHandler('employee_exit', {
  async getEntityPublicId(companyId, entityId, db) {
    return service.getEntityPublicIdForExitRecord(companyId, entityId);
  },
  async onApproved(companyId, entityId, context, trx) {
    await service.applyExitRecord(companyId, entityId, context, trx);
  },
});
