import type { Transaction } from '@work/kernel';

/** A "checked" tick on one result of a pay run (owner, 17 Dec 2026). */
export interface ResultCheck {
  readonly payrollResultId: string;
  readonly payrollRunId: string;
  readonly checkedBy: string;
  readonly checkedAt: Date;
}

/** Who took a tick off, and when. */
export interface TickRemoval {
  readonly removedBy: string;
  readonly removedAt: Date;
}

export interface ResultCheckStore {
  /** Ticks the result, or leaves an earlier tick as it was: the first person to tick it stays. */
  mark(transaction: Transaction, check: ResultCheck): Promise<void>;
  /** Takes the tick off, keeping the row marked removed (who, when). Nothing when there was none. */
  unmark(transaction: Transaction, payrollResultId: string, removal: TickRemoval): Promise<void>;
  forRun(transaction: Transaction, payrollRunId: string): Promise<readonly ResultCheck[]>;
}
