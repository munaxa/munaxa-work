import type { PeriodWindow, SourceAnswer } from './cross-module-ports.js';
import { sourceAnswered } from './cross-module-ports.js';

/**
 * What Loans tells Payroll (owner, 8 Dec 2026: "HR records loans, payroll deducts"): the loans and
 * advances an employment is repaying in a period, as HR recorded them. Terms only; what was already
 * repaid is Payroll's own record and is never asked of Loans.
 */
export interface LoanTerms {
  readonly loanId: string;
  readonly employmentId: string;
  readonly kind: string;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly amountMinor: string;
  readonly instalmentMinor: string;
}

export interface LoanSourcePort {
  /** Active loans whose first repayment month is on or before the period's start, by employment. */
  termsFor(
    employmentIds: readonly string[],
    period: PeriodWindow,
  ): Promise<SourceAnswer<readonly LoanTerms[]>>;
}

/** A composition without Loans: nothing is owed. */
export const noLoans: LoanSourcePort = {
  termsFor: () => Promise.resolve(sourceAnswered(new Map())),
};
