import type { Transaction } from '@work/kernel';

import type { AdvanceState } from '../domain/advance.js';

/** Days HR opened ahead for one person and leave type (`advance.ts`). One open row at most. */
export interface AdvanceStore {
  /**
   * The open row for this person and type. With `today` (an ISO date) only one that still counts
   * (`advanceLive`); without it, also one past its end, so opening again or closing can retire it.
   */
  current(
    transaction: Transaction,
    employmentId: string,
    leaveTypeId: string,
    today?: string,
  ): Promise<AdvanceState | undefined>;
  /** Every allowance that still counts on `today`, optionally for one person. */
  open(
    transaction: Transaction,
    today: string,
    employmentId?: string,
  ): Promise<readonly AdvanceState[]>;
  insert(transaction: Transaction, state: AdvanceState): Promise<void>;
  /** Ends an allowance. The row stays, soft-deleted, as the record of who opened what. */
  close(transaction: Transaction, id: string, at: Date): Promise<void>;
}
