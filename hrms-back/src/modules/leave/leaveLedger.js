import crypto from 'node:crypto';
import knex from '../../database/knex.js';

function round2(value) {
  return Number(Number(value || 0).toFixed(2));
}

export function isDeadlockError(error) {
  const code = error?.code || error?.cause?.code;
  const errno = error?.errno || error?.cause?.errno;
  return (
    code === 'ER_LOCK_DEADLOCK' ||
    code === 'ER_LOCK_WAIT_TIMEOUT' ||
    errno === 1213 ||
    errno === 1205
  );
}

/**
 * Retry a whole transaction on deadlock (SDS 10.5).
 */
export async function withDeadlockRetry(fn, attempts = 3) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isDeadlockError(error) || attempt === attempts - 1) throw error;
    }
  }
  throw lastError;
}

/**
 * Find and lock (or create then lock) the cached balance row for an allocation.
 */
export async function lockBalanceRow(companyId, allocation, db = knex) {
  const where = {
    company_id: companyId,
    employee_id: allocation.employee_id,
    leave_type_id: allocation.leave_type_id,
    cycle_start_date: allocation.cycle_start_date,
  };
  let balance = await db('leave_balances').where(where).forUpdate().first();
  if (!balance) {
    await db('leave_balances').insert({
      public_id: crypto.randomUUID(),
      company_id: companyId,
      employee_id: allocation.employee_id,
      leave_type_id: allocation.leave_type_id,
      leave_allocation_id: allocation.id,
      cycle_start_date: allocation.cycle_start_date,
      cycle_end_date: allocation.cycle_end_date,
      allocated_days: 0,
      accrued_days: 0,
      carried_forward_days: 0,
      pending_days: 0,
      taken_days: 0,
      available_days: 0,
      is_active: true,
    });
    balance = await db('leave_balances').where(where).forUpdate().first();
  }
  return balance;
}

/**
 * Append a ledger row and update the balance cache in the same transaction.
 * `balanceRow` is mutated so later entries in the same transaction see the new values.
 */
export async function postLedgerEntry(companyId, allocation, balanceRow, entry, db = knex) {
  const days = round2(entry.days);
  if (!Number.isFinite(days) || days === 0) {
    throw new Error('Ledger entry must have a non-zero amount');
  }

  const sumRow = await db('leave_transactions')
    .where({ company_id: companyId, leave_allocation_id: allocation.id })
    .sum('days as balance')
    .first();
  const balanceAfter = round2(Number(sumRow?.balance || 0) + days);

  const [transactionId] = await db('leave_transactions').insert({
    company_id: companyId,
    employee_id: allocation.employee_id,
    leave_allocation_id: allocation.id,
    leave_application_id: entry.leave_application_id || null,
    transaction_type: entry.transaction_type,
    transaction_date: entry.transaction_date,
    days,
    balance_after: balanceAfter,
    reference_type: entry.reference_type || null,
    reference_id: entry.reference_id || null,
    comments: entry.comments || null,
    idempotency_key: entry.idempotency_key || null,
    created_by_user_id: entry.created_by_user_id || null,
  });

  const next = {
    allocated_days: round2(balanceRow.allocated_days),
    accrued_days: round2(balanceRow.accrued_days),
    carried_forward_days: round2(balanceRow.carried_forward_days),
    pending_days: round2(balanceRow.pending_days),
    taken_days: round2(balanceRow.taken_days),
    available_days: round2(balanceRow.available_days),
  };

  switch (entry.transaction_type) {
    case 'allocation':
      next.allocated_days = round2(next.allocated_days + days);
      next.available_days = round2(next.available_days + days);
      break;
    case 'accrual':
      next.accrued_days = round2(next.accrued_days + days);
      next.available_days = round2(next.available_days + days);
      break;
    case 'carry_forward':
      next.carried_forward_days = round2(next.carried_forward_days + days);
      next.available_days = round2(next.available_days + days);
      break;
    case 'hold':
    case 'hold_release':
      // hold: days is negative, pending goes up. hold_release: days is positive, pending goes down.
      next.pending_days = round2(next.pending_days - days);
      next.available_days = round2(next.available_days + days);
      break;
    case 'usage':
      // usage: days is negative, taken goes up.
      next.taken_days = round2(next.taken_days - days);
      next.available_days = round2(next.available_days + days);
      break;
    case 'adjustment':
    case 'reversal':
    case 'expiry':
    case 'encashment':
    default:
      next.available_days = round2(next.available_days + days);
      break;
  }

  await db('leave_balances')
    .where({ company_id: companyId, id: balanceRow.id })
    .update({ ...next, updated_at: db.fn.now() });

  Object.assign(balanceRow, next);

  return db('leave_transactions').where({ company_id: companyId, id: transactionId }).first();
}
