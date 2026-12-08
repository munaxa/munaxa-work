import {
  success,
  type Command,
  type HandlerFailure,
  type Result,
  type Transaction,
} from '@work/kernel';

import {
  checkedAmount,
  checkedClaimDate,
  checkedOvertime,
  claimRefusal,
  overlapsOvertime,
  type ClaimState,
  type ClaimTypeState,
} from '../domain/leave-claim.js';
import { claimableAttachments } from './attachment.use-case.js';
import { namedAttachments } from '../domain/leave-attachment.js';
import { refusedBy } from './leave-context.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/** What a new claim must pass before it is stored (ADR-0087). */

export interface RaiseOwnClaim extends Command {
  readonly commandName: 'leave.raise-own-claim';
  readonly claimTypeId: string;
  readonly workDate: string;
  readonly startTime?: string;
  readonly endTime?: string;
  readonly amount?: string;
  readonly project?: string;
  readonly note?: string;
  readonly attachmentId?: string;
  /** Several uploads for this claim (owner, 8 Dec 2026), at most five with `attachmentId`. */
  readonly attachmentIds?: readonly string[];
}

/**
 * Whether this job already has overtime waiting or approved for any of these minutes of this day
 * (security review L-1): the same hours claimed twice would be paid twice by hand.
 */
const overtimeAlreadyClaimed = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  employmentId: string,
  claim: Pick<ClaimState, 'workDate' | 'startMinute' | 'endMinute'>,
): Promise<boolean> => {
  if (claim.startMinute === undefined || claim.endMinute === undefined) return false;

  const own = await dependencies.stores.claims.list(transaction, {
    employmentIds: [employmentId],
    limit: 1000,
  });

  return own.some((other) => overlapsOvertime(claim, other));
};

const detailsOf = (
  type: ClaimTypeState,
  command: RaiseOwnClaim,
): Result<Partial<ClaimState>, HandlerFailure> => {
  if (type.kind === 'overtime') {
    const times = checkedOvertime(command.startTime, command.endTime);

    return times.ok ? success(times.value) : refusedBy(times.error);
  }

  const currency = type.currency ?? 'JOD';
  const amount = checkedAmount(command.amount, currency);

  return amount.ok ? success({ amount: amount.value, currency }) : refusedBy(amount.error);
};

export interface ClaimCheck {
  readonly type: ClaimTypeState;
  readonly command: RaiseOwnClaim;
  readonly employmentId: string;
  readonly today: string;
}

/** The date, the times or amount, and the document, as the type asks for them. */
export const checkedClaim = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  check: ClaimCheck,
): Promise<Result<Partial<ClaimState> & { readonly workDate: string }, HandlerFailure>> => {
  const { type, command } = check;
  const date = checkedClaimDate(command.workDate, check.today);
  const details = detailsOf(type, command);

  if (!date.ok) return refusedBy(date.error);
  if (!details.ok) return details;
  const named = namedAttachments(command);

  if (named === undefined) return refusedBy(claimRefusal('too_many_attachments'));
  if (type.attachmentRequired && named.length === 0) {
    return refusedBy(claimRefusal('attachment_required'));
  }
  if (named.length > 0) {
    const usable = await claimableAttachments(transaction, dependencies, named, check.employmentId);

    if (!usable.ok) return refusedBy(usable.error);
  }
  const asked = { workDate: date.value, ...details.value };
  if (await overtimeAlreadyClaimed(transaction, dependencies, check.employmentId, asked)) {
    return refusedBy(claimRefusal('claim_overlaps'));
  }
  return success(asked);
};
