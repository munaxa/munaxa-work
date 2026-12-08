import type { Transaction } from '@work/kernel';

import type { LeaveAttachmentState } from '../domain/leave-attachment.js';

/**
 * Files attached to leave requests (ADR-0086). The bytes are read only through `content`, and only
 * after the caller has been allowed the request they belong to.
 */
export interface AttachmentStore {
  insert(transaction: Transaction, state: LeaveAttachmentState, content: Uint8Array): Promise<void>;
  /** An attachment nobody has claimed yet, or `undefined`. */
  unclaimed(transaction: Transaction, id: string): Promise<LeaveAttachmentState | undefined>;
  /** Links an unclaimed attachment to a request; false when somebody claimed it first. */
  claim(transaction: Transaction, id: string, leaveRequestId: string): Promise<boolean>;
  /** Links an unclaimed attachment to an overtime or expense claim; false when it was taken. */
  claimForClaim(transaction: Transaction, id: string, leaveClaimId: string): Promise<boolean>;
  forClaim(
    transaction: Transaction,
    leaveClaimId: string,
  ): Promise<LeaveAttachmentState | undefined>;
  forRequest(
    transaction: Transaction,
    leaveRequestId: string,
  ): Promise<LeaveAttachmentState | undefined>;
  /** Every file of a request, oldest first (owner, 8 Dec 2026: several files per request). */
  allForRequest(
    transaction: Transaction,
    leaveRequestId: string,
  ): Promise<readonly LeaveAttachmentState[]>;
  /** Every file of an overtime or expense claim, oldest first. */
  allForClaim(
    transaction: Transaction,
    leaveClaimId: string,
  ): Promise<readonly LeaveAttachmentState[]>;
  content(transaction: Transaction, id: string): Promise<Uint8Array | undefined>;
  /** How many files this person uploaded that no request has claimed yet. */
  unclaimedBy(transaction: Transaction, uploadedBy: string): Promise<number>;
  /** Removes, for good, the company's unclaimed files uploaded before `before` (review M-2). */
  removeUnclaimedBefore(transaction: Transaction, before: Date): Promise<number>;
}
