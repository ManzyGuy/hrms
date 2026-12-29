import knex from '../../database/knex.js';
import { registerEntityHandler } from './approvals.service.js';
import EmployeeModel from '../employees/models/EmployeeModel.js';
import { PROFILE_FIELDS } from '../employees/employees.service.js';
import { BadRequestError, NotFoundError } from '../../utils/errors.js';

const DATE_FIELDS = ['date_of_birth'];
const NULLABLE_FIELDS = ['middle_name', 'date_of_birth', 'gender', 'marital_status', 'nationality'];

async function setRequestStatus(companyId, requestId, status, db) {
  await db('profile_correction_requests')
    .where({ company_id: companyId, id: requestId })
    .update({ status, updated_at: db.fn.now() });
}

function validateProposal(fieldName, value) {
  if (!PROFILE_FIELDS.includes(fieldName)) {
    throw new BadRequestError('This field cannot be changed through a profile correction');
  }
  const text = value === null || value === undefined ? '' : String(value).trim();
  if (!text) {
    if (NULLABLE_FIELDS.includes(fieldName)) return null;
    throw new BadRequestError('The proposed value cannot be empty');
  }
  if (DATE_FIELDS.includes(fieldName) && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new BadRequestError('Date must use YYYY-MM-DD');
  }
  return text;
}

async function requireRequest(companyId, requestId, trx, lock = false) {
  const query = trx('profile_correction_requests').where({ company_id: companyId, id: requestId });
  if (lock) query.forUpdate();
  const request = await query.first();
  if (!request) throw new NotFoundError('Profile correction request not found');
  return request;
}

registerEntityHandler('profile_correction_request', {
  async getEntityPublicId(companyId, entityId, db = knex) {
    const row = await db('profile_correction_requests')
      .where({ company_id: companyId, id: entityId })
      .first('public_id');
    return row?.public_id ?? null;
  },

  async onApproved(companyId, entityId, _context, trx) {
    const request = await requireRequest(companyId, entityId, trx, true);
    const value = validateProposal(request.field_name, request.proposed_value);
    const employee = await EmployeeModel.findById(companyId, request.employee_id, trx);
    if (!employee) throw new NotFoundError('Employee not found');

    await EmployeeModel.update(companyId, employee.public_id, { [request.field_name]: value }, trx);
    await setRequestStatus(companyId, request.id, 'approved', trx);
  },

  async onRejected(companyId, entityId, _context, trx) {
    const request = await requireRequest(companyId, entityId, trx);
    await setRequestStatus(companyId, request.id, 'rejected', trx);
  },

  async onReturned(companyId, entityId, _context, trx) {
    const request = await requireRequest(companyId, entityId, trx);
    await setRequestStatus(companyId, request.id, 'returned', trx);
  },

  async onCancelled(companyId, entityId, _context, trx) {
    const request = await requireRequest(companyId, entityId, trx);
    await setRequestStatus(companyId, request.id, 'cancelled', trx);
  },
});

export { validateProposal };
