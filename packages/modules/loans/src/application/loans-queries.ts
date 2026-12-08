import {
  err,
  success,
  type HandlerFailure,
  type Query,
  type QueryHandler,
  type Result,
} from '@work/kernel';

import { loanView, loanViews } from './loans-views.js';
import { notFound } from './loans-context.js';
import { LoansPermissions } from './loans-permissions.js';
import type { LoansDependencies } from './loans-dependencies.js';
import type { LoanPageView, LoanTermsView, LoanView } from '../contracts/views.js';

/**
 * Reading loans: HR's list and one loan, the employee's own, and the terms Payroll reads for a run.
 * Each view asks Payroll once for what it took, so a balance is never stored and never stale.
 */

const DEFAULT_SIZE = 50;
const MAX_SIZE = 100;
const MAX_EMPLOYMENTS = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ListLoans extends Query {
  readonly queryName: 'loans.list-loans';
  readonly employmentId?: string;
  readonly state?: string;
  readonly page?: number;
  readonly size?: number;
}

export interface ReadLoan extends Query {
  readonly queryName: 'loans.read-loan';
  readonly loanId: string;
}

export interface ReadMyLoans extends Query {
  readonly queryName: 'loans.my-loans';
}

export interface ReadPayrollTerms extends Query {
  readonly queryName: 'loans.payroll-terms';
  readonly employmentIds: readonly string[];
  /** `YYYY-MM-DD`: the pay period's first day. Loans starting after its month are left out. */
  readonly periodStart: string;
}

const invalid = <T>(field: string, message: string): Result<T, HandlerFailure> =>
  err({ kind: 'validation', failures: [{ field, message }] });

export const listLoansHandler = (
  dependencies: LoansDependencies,
): QueryHandler<ListLoans, LoanPageView> => ({
  queryName: 'loans.list-loans',
  permission: LoansPermissions.read,

  handle: async (query) => {
    if (query.employmentId !== undefined && !UUID.test(String(query.employmentId))) {
      return invalid('employmentId', 'an employment id');
    }
    const size = Math.min(
      Math.max(Number(query.size ?? DEFAULT_SIZE) || DEFAULT_SIZE, 1),
      MAX_SIZE,
    );
    const page = Math.max(Number(query.page ?? 0) || 0, 0);
    const found = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.loans.page(
        transaction,
        {
          ...(query.employmentId === undefined ? {} : { employmentId: query.employmentId }),
          ...(query.state === 'active' || query.state === 'cancelled'
            ? { state: query.state }
            : {}),
        },
        { limit: size, offset: page * size },
      ),
    );
    const items = await loanViews(found.items, (ids) => dependencies.repayments.repaymentsFor(ids));
    return success({ items, total: found.total });
  },
});

export const readLoanHandler = (
  dependencies: LoansDependencies,
): QueryHandler<ReadLoan, LoanView> => ({
  queryName: 'loans.read-loan',
  permission: LoansPermissions.read,

  handle: async (query) => {
    if (!UUID.test(String(query.loanId))) return notFound();
    const loan = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.loans.byId(transaction, query.loanId),
    );
    if (loan === undefined) return notFound();
    const repaid = await dependencies.repayments.repaymentsFor([loan.loanId]);
    return success(
      loanView(loan, repaid === undefined ? undefined : (repaid.get(loan.loanId) ?? [])),
    );
  },
});

export const readMyLoansHandler = (
  dependencies: LoansDependencies,
): QueryHandler<ReadMyLoans, { readonly items: readonly LoanView[] }> => ({
  queryName: 'loans.my-loans',
  permission: LoansPermissions.readOwn,

  handle: async () => {
    const own = await dependencies.audience.ownEmployment();
    if (own === undefined) return success({ items: [] });
    const found = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.loans.page(transaction, { employmentId: own }, { limit: MAX_SIZE, offset: 0 }),
    );
    const items = await loanViews(found.items, (ids) => dependencies.repayments.repaymentsFor(ids));
    return success({ items });
  },
});

export const readPayrollTermsHandler = (
  dependencies: LoansDependencies,
): QueryHandler<ReadPayrollTerms, { readonly loans: readonly LoanTermsView[] }> => ({
  queryName: 'loans.payroll-terms',
  permission: LoansPermissions.read,

  handle: async (query) => {
    const ids: unknown = query.employmentIds;
    if (
      !Array.isArray(ids) ||
      ids.length > MAX_EMPLOYMENTS ||
      !ids.every((id): id is string => typeof id === 'string' && UUID.test(id))
    ) {
      return invalid('employmentIds', 'up to 500 employment ids');
    }
    if (typeof query.periodStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(query.periodStart)) {
      return invalid('periodStart', 'a date, YYYY-MM-DD');
    }
    const loans = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.loans.activeFor(transaction, ids, query.periodStart.slice(0, 7)),
    );
    return success({
      loans: loans.map((loan) => ({
        loanId: loan.loanId,
        employmentId: loan.employmentId,
        kind: loan.kind,
        currencyCode: loan.amount.currencyCode,
        currencyExponent: loan.amount.currencyExponent,
        amountMinor: loan.amount.amountMinor.toString(),
        instalmentMinor: loan.instalmentMinor.toString(),
      })),
    });
  },
});
