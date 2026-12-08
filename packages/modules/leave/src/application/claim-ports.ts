import type { Transaction } from '@work/kernel';

import type {
  ClaimDecisionState,
  ClaimKind,
  ClaimState,
  ClaimStateName,
  ClaimTypeState,
} from '../domain/leave-claim.js';

/** Overtime and reimbursement claims, their types and their decisions (ADR-0087). */

export interface ClaimFilter {
  /** Only these jobs; absent means the whole company. An empty list finds nothing. */
  readonly employmentIds?: readonly string[];
  readonly state?: ClaimStateName;
  /** Only this kind, and only this day (a day of work from home, security review L-4). */
  readonly kind?: ClaimKind;
  readonly workDate?: string;
  readonly limit: number;
}

export interface ClaimStore {
  insertType(transaction: Transaction, state: ClaimTypeState): Promise<void>;
  /** False when the type moved on since `expectedVersion`. */
  updateType(
    transaction: Transaction,
    state: ClaimTypeState,
    expectedVersion: number,
  ): Promise<boolean>;
  types(transaction: Transaction, kind?: ClaimKind): Promise<readonly ClaimTypeState[]>;
  typeById(transaction: Transaction, id: string): Promise<ClaimTypeState | undefined>;

  insert(transaction: Transaction, claim: ClaimState): Promise<void>;
  /** False when the claim moved on since `expectedVersion`. */
  update(transaction: Transaction, claim: ClaimState, expectedVersion: number): Promise<boolean>;
  byId(transaction: Transaction, id: string): Promise<ClaimState | undefined>;
  /** Newest first. */
  list(transaction: Transaction, filter: ClaimFilter): Promise<readonly ClaimState[]>;
  /**
   * The approved overtime claims of these jobs worked between `from` and `to` (both included),
   * oldest first: what payroll pays (owner, 8 Dec 2026). At most `limit`.
   */
  approvedOvertime(
    transaction: Transaction,
    employmentIds: readonly string[],
    window: { readonly from: string; readonly to: string; readonly limit: number },
  ): Promise<readonly ClaimState[]>;

  insertDecision(transaction: Transaction, decision: ClaimDecisionState): Promise<void>;
  decisions(transaction: Transaction, claimId: string): Promise<readonly ClaimDecisionState[]>;
}
