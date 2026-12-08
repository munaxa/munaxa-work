import { runWithServiceGrant, type Query } from '@work/kernel';
import { LoansPermissions, type LoanTermsView, type ReadPayrollTerms } from '@work/loans';
import {
  sourceAnswered,
  sourceUnavailable,
  type LoanSourcePort,
  type LoanTerms,
  type PeriodWindow,
  type SourceAnswer,
} from '@work/payroll';

import type { Asking } from './asking.js';

const PAGE = 500;

/**
 * The loans and advances being repaid, asked of Loans' published `loans.payroll-terms` under a
 * bounded grant (owner, 8 Dec 2026). Terms only: what was repaid is Payroll's own record. A failed
 * ask is `known: false`, which blocks those employments rather than paying as if nothing were owed.
 */
export class PayrollLoanSource implements LoanSourcePort {
  public constructor(private readonly dispatcher: Asking) {}

  public async termsFor(
    employmentIds: readonly string[],
    period: PeriodWindow,
  ): Promise<SourceAnswer<readonly LoanTerms[]>> {
    const out = new Map<string, LoanTerms[]>();
    for (let start = 0; start < employmentIds.length; start += PAGE) {
      const loans = await this.page(employmentIds.slice(start, start + PAGE), period.periodStart);
      if (loans === undefined) return sourceUnavailable();
      for (const loan of loans)
        out.set(loan.employmentId, [...(out.get(loan.employmentId) ?? []), loan]);
    }
    return sourceAnswered(out);
  }

  private async page(
    employmentIds: readonly string[],
    periodStart: string,
  ): Promise<readonly LoanTermsView[] | undefined> {
    try {
      const result = await runWithServiceGrant(
        {
          module: 'payroll',
          operation: 'payroll.calculate',
          permits: [LoansPermissions.read],
          reason: 'Reading the loan instalments due in the pay period',
        },
        () =>
          this.dispatcher.ask<{ loans: readonly LoanTermsView[] }>({
            queryName: 'loans.payroll-terms',
            employmentIds,
            periodStart,
          } satisfies ReadPayrollTerms as Query),
      );
      return result.ok ? result.value.loans : undefined;
    } catch {
      return undefined;
    }
  }
}
