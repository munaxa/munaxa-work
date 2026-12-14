import type { Transaction } from '@work/kernel';

import { refuse, type LeaveResult } from '../domain/leave-rejection.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * A deleted (retired) type takes no new requests (owner, 14 Dec 2026); what was already asked with
 * it stays, so a request stored before the delete (it has a `requestId`) can still be sent, approved or
 * re-checked. Otherwise the request goes on to find its rule.
 */
export const openTypeThen = async <TValue>(
  transaction: Transaction,
  dependencies: LeaveDependencies,
  input: { readonly leaveTypeId: string; readonly requestId?: string },
  next: () => Promise<LeaveResult<TValue>>,
): Promise<LeaveResult<TValue>> => {
  if (input.requestId !== undefined) return next();
  const type = await dependencies.stores.types.byId(transaction, input.leaveTypeId);
  return type?.status === 'superseded' ? refuse('leave_type_not_published') : next();
};

/**
 * Whether an accrual run may give days on a policy's type (owner, 14 Dec 2026: "Stop new days, keep
 * earned"). A deleted type gives nothing for a period that starts on or after the day it was
 * deleted; a period that began before it (the month or year it was deleted in) is still given in
 * full, since it was mostly earned while the type was in use. A type retired before the day was
 * recorded gives nothing new at all. Days already granted are never touched, so they stay in the
 * balance and are still paid when the person leaves.
 */
export const accruesFrom = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  period: { readonly leaveTypeId: string; readonly start: string },
): Promise<LeaveResult<true>> => {
  const type = await dependencies.stores.types.byId(transaction, period.leaveTypeId);
  if (type?.status !== 'superseded') return { ok: true, value: true };
  const retiredOn = type.metadata['retiredOn'];
  return retiredOn !== undefined && period.start < retiredOn
    ? { ok: true, value: true }
    : refuse('leave_type_deleted');
};
