import type { Transaction } from '@work/kernel';

import type { LoanRecord, Repayment } from '../domain/loan.js';

/** The loans table. Terms are written once; only a cancellation changes a row. */
export interface LoanStore {
  insert(transaction: Transaction, loan: LoanRecord): Promise<void>;
  byId(transaction: Transaction, loanId: string): Promise<LoanRecord | undefined>;
  /**
   * Waits for, then holds until commit, the lock Payroll's finalize takes for the tenant
   * (`payroll-finalize:<tenant>`), so a cancellation and a finalize run one after the other
   * (security review L-1, 8 Dec 2026).
   */
  holdFinalizeLock(transaction: Transaction): Promise<void>;
  /** `false` when the version moved: somebody else changed it first. */
  cancel(
    transaction: Transaction,
    loan: LoanRecord,
    cancellation: { readonly at: Date; readonly by: string; readonly reason: string },
  ): Promise<boolean>;
  page(
    transaction: Transaction,
    filter: LoanFilter,
    page: { readonly limit: number; readonly offset: number },
  ): Promise<{ readonly items: readonly LoanRecord[]; readonly total: number }>;
  /** Active loans of these employments whose first month is on or before `month` (`YYYY-MM`). */
  activeFor(
    transaction: Transaction,
    employmentIds: readonly string[],
    month: string,
  ): Promise<readonly LoanRecord[]>;
}

export interface LoanFilter {
  readonly employmentId?: string;
  readonly state?: string;
}

/** What Payroll has taken for these loans, or `undefined` when Payroll could not be asked. */
export interface RepaymentSourcePort {
  repaymentsFor(
    loanIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly Repayment[]> | undefined>;
}

/** Whether an employment exists in this tenant; nothing more. */
export interface EmploymentDirectoryPort {
  exists(employmentId: string): Promise<boolean>;
}

/** Who "me" is, from the verified membership only. Every failure is "nobody". */
export interface LoansAudiencePort {
  ownEmployment(): Promise<string | undefined>;
}

export interface Clock {
  now(): Date;
}
