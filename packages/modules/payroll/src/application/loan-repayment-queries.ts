import { err, success, type Query, type QueryHandler } from '@work/kernel';

import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

/**
 * What Payroll took for these loans in finalized, unreversed runs (owner, 8 Dec 2026). Asked by
 * Loans, under a bounded grant, to show a balance and a schedule: a repayment exists only here, so
 * the balance is derived from it rather than stored twice. Amounts of loan lines only; nothing about
 * the pay they were taken from.
 */

export const MAX_LOANS_PER_ASK = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ReadLoanRepayments extends Query {
  readonly queryName: 'payroll.loan-repayments';
  readonly loanIds: readonly string[];
}

export interface LoanRepaymentView {
  readonly loanId: string;
  readonly payrollRunId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly amountMinor: string;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly finalizedAt: string;
}

export const readLoanRepaymentsHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadLoanRepayments, { readonly repayments: readonly LoanRepaymentView[] }> => ({
  queryName: 'payroll.loan-repayments',
  permission: PayrollPermissions.readResult,

  handle: async (query) => {
    const loanIds: unknown = query.loanIds;
    if (
      !Array.isArray(loanIds) ||
      loanIds.length > MAX_LOANS_PER_ASK ||
      !loanIds.every((id): id is string => typeof id === 'string' && UUID.test(id))
    ) {
      return err({
        kind: 'validation' as const,
        failures: [{ field: 'loanIds', message: 'up to 200 loan ids' }],
      });
    }
    return dependencies.unitOfWork.execute(async (transaction) => {
      const repayments = await dependencies.stores.loanRepayments.repaymentsFor(
        transaction,
        loanIds,
      );
      return success({
        repayments: repayments.map((repayment) => ({
          loanId: repayment.loanId,
          payrollRunId: repayment.payrollRunId,
          periodStart: repayment.periodStart,
          periodEnd: repayment.periodEnd,
          amountMinor: repayment.amountMinor.toString(),
          currencyCode: repayment.currencyCode,
          currencyExponent: repayment.currencyExponent,
          finalizedAt: repayment.finalizedAt.toISOString(),
        })),
      });
    });
  },
});
