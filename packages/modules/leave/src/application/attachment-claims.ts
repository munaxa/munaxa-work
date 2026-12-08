import type { Transaction } from '@work/kernel';

import { ATTACHMENT_REFERENCE_PREFIX } from '../domain/leave-attachment.js';
import { accept, refuse, type LeaveResult } from '../domain/leave-rejection.js';
import { currentActor } from './leave-context.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * A request or claim taking the uploads it names (ADR-0086): each one the caller's own, for this
 * job, not yet taken; and since 8 Dec 2026 several of them, at most five.
 */

/**
 * Links an uploaded file to the request just raised, inside that request's transaction. Only the
 * person who uploaded it, for the same job, and only once; anything else is "not found".
 */
export const claimableAttachment = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  attachmentId: string,
  employmentId: string,
): Promise<LeaveResult<string>> => {
  const found = await dependencies.stores.attachments.unclaimed(transaction, attachmentId);

  if (
    found === undefined ||
    found.uploadedBy !== currentActor() ||
    found.employmentId !== employmentId
  ) {
    return refuse('attachment_not_found');
  }
  return accept(`${ATTACHMENT_REFERENCE_PREFIX}${found.id}`);
};

export const claimAttachment = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  attachmentIds: string | readonly string[] | undefined,
  leaveRequestId: string,
): Promise<void> => {
  const ids =
    attachmentIds === undefined
      ? []
      : typeof attachmentIds === 'string'
        ? [attachmentIds]
        : attachmentIds;

  for (const attachmentId of ids) {
    // Checked above in the same transaction; losing a race here rolls the whole request back.
    if (!(await dependencies.stores.attachments.claim(transaction, attachmentId, leaveRequestId))) {
      throw new Error('The attachment was claimed by another request at the same moment.');
    }
  }
};

/** Every upload named must be the caller's own, for this job, and not yet claimed. */
export const claimableAttachments = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  attachmentIds: readonly string[],
  employmentId: string,
): Promise<LeaveResult<string | undefined>> => {
  let first: string | undefined;

  for (const attachmentId of attachmentIds) {
    const usable = await claimableAttachment(transaction, dependencies, attachmentId, employmentId);

    if (!usable.ok) return usable;
    first ??= usable.value;
  }
  return accept(first);
};

export const tooManyAttachments = <TValue>(): LeaveResult<TValue> =>
  refuse<TValue>('too_many_attachments');
