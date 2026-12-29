import knex from '../../database/knex.js';
import { registerEntityHandler } from '../approvals/approvals.service.js';
import { lockBalanceRow, postLedgerEntry } from './leaveLedger.js';

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

async function lockApplication(companyId, applicationId, trx) {
  return trx('leave_applications')
    .where({ company_id: companyId, id: applicationId })
    .forUpdate()
    .first();
}

/**
 * Find the allocation used by the most recent hold for this application.
 */
async function allocationForApplication(companyId, applicationId, trx) {
  const hold = await trx('leave_transactions')
    .where({
      company_id: companyId,
      leave_application_id: applicationId,
      transaction_type: 'hold',
    })
    .orderBy('id', 'desc')
    .first();
  if (!hold || !hold.leave_allocation_id) return null;
  return trx('employee_leave_allocations')
    .where({ company_id: companyId, id: hold.leave_allocation_id })
    .first();
}

async function lockEmployeeAndBalance(companyId, application, allocation, trx) {
  // Lock order: employee row, then balance row (SDS 10.5).
  await trx('employees')
    .where({ company_id: companyId, id: application.employee_id })
    .forUpdate()
    .first();
  return lockBalanceRow(companyId, allocation, trx);
}

registerEntityHandler('leave_application', {
  async getEntityPublicId(companyId, entityId, db = knex) {
    const row = await db('leave_applications')
      .where({ company_id: companyId, id: entityId })
      .first('public_id');
    return row?.public_id ?? null;
  },

  async onApproved(companyId, entityId, context, trx) {
    const application = await lockApplication(companyId, entityId, trx);
    if (!application || application.status === 'approved') return;

    const allocation = await allocationForApplication(companyId, application.id, trx);
    if (allocation) {
      const balance = await lockEmployeeAndBalance(companyId, application, allocation, trx);
      const totalDays = Number(application.total_days);
      const common = {
        leave_application_id: application.id,
        transaction_date: todayString(),
        reference_type: 'leave_application',
        reference_id: application.id,
        created_by_user_id: context.actorUserId,
      };
      // Release the hold and post the usage together.
      await postLedgerEntry(
        companyId,
        allocation,
        balance,
        {
          ...common,
          transaction_type: 'hold_release',
          days: totalDays,
          comments: 'Hold released on final approval',
          idempotency_key: `release:${context.instance.id}`,
        },
        trx,
      );
      await postLedgerEntry(
        companyId,
        allocation,
        balance,
        {
          ...common,
          transaction_type: 'usage',
          days: -totalDays,
          comments: 'Leave taken (approved)',
          idempotency_key: `usage:${context.instance.id}`,
        },
        trx,
      );
    }

    await trx('leave_applications')
      .where({ company_id: companyId, id: application.id })
      .update({ status: 'approved', updated_at: trx.fn.now() });
  },

  async onRejected(companyId, entityId, context, trx) {
    await releaseHold(companyId, entityId, 'rejected', context, trx);
  },

  async onReturned(companyId, entityId, context, trx) {
    await releaseHold(companyId, entityId, 'returned', context, trx);
  },

  async onCancelled(companyId, entityId, context, trx) {
    await releaseHold(companyId, entityId, 'cancelled', context, trx);
  },
});

async function releaseHold(companyId, applicationId, status, context, trx) {
  const application = await lockApplication(companyId, applicationId, trx);
  // Only a pending application has a hold to release. This also guards
  // repeated cancel calls.
  if (!application || application.status !== 'pending') return;

  const allocation = await allocationForApplication(companyId, application.id, trx);
  if (allocation) {
    const balance = await lockEmployeeAndBalance(companyId, application, allocation, trx);
    await postLedgerEntry(
      companyId,
      allocation,
      balance,
      {
        leave_application_id: application.id,
        transaction_type: 'hold_release',
        days: Number(application.total_days),
        transaction_date: todayString(),
        reference_type: 'leave_application',
        reference_id: application.id,
        comments: `Hold released (${status})`,
        idempotency_key: `release:${context.instance.id}`,
        created_by_user_id: context.actorUserId,
      },
      trx,
    );
  }

  await trx('leave_applications')
    .where({ company_id: companyId, id: application.id })
    .update({ status, updated_at: trx.fn.now() });
}
