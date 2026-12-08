import type { Transaction } from '@work/kernel';

/** One finalized loan repayment: a loan line of a finalized, unreversed run. */
export interface LoanRepayment {
  readonly loanId: string;
  readonly payrollRunId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly amountMinor: bigint;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly finalizedAt: Date;
}

export interface LoansOnRun {
  readonly period: { readonly periodStart: string; readonly periodEnd: string };
  readonly loans: readonly { readonly loanId: string; readonly employmentId: string }[];
}

/** Payroll's own record of what it took for loans (owner, 8 Dec 2026). */
export interface LoanRepaymentStore {
  repaymentsFor(
    transaction: Transaction,
    loanIds: readonly string[],
  ): Promise<readonly LoanRepayment[]>;
  /** The loans this run takes an instalment for, by employment, and the run's period. */
  loansOnRun(transaction: Transaction, payrollRunId: string): Promise<LoansOnRun>;
  /** Loans on this run whose repayments moved since capture. Call after the finalize lock. */
  movedSinceCapture(transaction: Transaction, payrollRunId: string): Promise<readonly string[]>;
}
