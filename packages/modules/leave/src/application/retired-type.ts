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
