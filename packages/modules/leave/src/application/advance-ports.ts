import type { Transaction } from '@work/kernel';

import type { AdvanceState } from '../domain/advance.js';

/** Days HR opened ahead for one person and leave type (`advance.ts`). One open row at most. */
export interface AdvanceStore {
  current(
    transaction: Transaction,
    employmentId: string,
    leaveTypeId: string,
  ): Promise<AdvanceState | undefined>;
  /** Every open allowance, optionally for one person. */
  open(transaction: Transaction, employmentId?: string): Promise<readonly AdvanceState[]>;
  insert(transaction: Transaction, state: AdvanceState): Promise<void>;
  /** Ends an allowance. The row stays, soft-deleted, as the record of who opened what. */
  close(transaction: Transaction, id: string, at: Date): Promise<void>;
}
