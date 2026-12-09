import { success, type Query, type QueryHandler, type Transaction } from '@work/kernel';

import { digestOfSet } from '../domain/digest.js';
import { notFound } from './payroll-context.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

/**
 * What a run asks a person to look at before approving it (independent payroll audit, 9 Dec 2026,
 * finding 11).
 *
 * A country pack marks a line it could not fully confirm (a Social Security wage worked out from
 * this month's pay, an allowance whose treatment is not confirmed, a salary under the minimum wage)
 * with a review code. Those codes used to show only on the one payslip somebody happened to open, so
 * a run could be approved with nobody having seen them. Now the run lists them, and approval must
 * carry the digest of the list the approver saw.
 *
 * **Codes only, never an amount.** The list says that a person's Social Security wage needs checking,
 * not what it is.
 */

export interface ReviewItem {
  readonly payrollResultId: string;
  readonly employmentId: string;
  /** Distinct review codes across the result's earning and deduction lines, sorted. */
  readonly codes: readonly string[];
}

export interface ReviewStore {
  /** Every result of the run carrying at least one review code, by employment. */
  itemsForRun(transaction: Transaction, payrollRunId: string): Promise<readonly ReviewItem[]>;
}

/**
 * The fingerprint of a review list: same people, same codes, same digest, in any order. A recalculation
 * that adds or changes a code changes it, so an acknowledgement made before cannot approve after.
 */
export const reviewDigestOf = (items: readonly ReviewItem[]): string =>
  digestOfSet(items.map((item) => `${item.employmentId}:${[...item.codes].sort().join(',')}`));

export interface ReadRunReview extends Query {
  readonly queryName: 'payroll.run-review';
  readonly payrollRunId: string;
}

export interface RunReview {
  readonly payrollRunId: string;
  readonly items: readonly ReviewItem[];
  /** What `payroll.approve` must carry as `reviewDigest` when `items` is not empty. */
  readonly digest: string;
}

/** Behind `payroll.read-result`, like every read that is about a named person's pay. */
export const readRunReviewHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadRunReview, RunReview> => ({
  queryName: 'payroll.run-review',
  permission: PayrollPermissions.readResult,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const run = await dependencies.stores.runs.byId(transaction, query.payrollRunId);
      if (run === undefined) return notFound<RunReview>('payroll-run');

      const items = await dependencies.stores.reviews.itemsForRun(transaction, run.payrollRunId);
      return success({ payrollRunId: run.payrollRunId, items, digest: reviewDigestOf(items) });
    }),
});

/** Review codes of a line's detail, whatever shape an older line was written in. */
export const reviewCodesOf = (detail: unknown): readonly string[] => {
  if (typeof detail !== 'object' || detail === null) return [];
  const statutory = (detail as { readonly statutory?: unknown }).statutory;
  if (typeof statutory !== 'object' || statutory === null) return [];
  const warnings = (statutory as { readonly warnings?: unknown }).warnings;
  return Array.isArray(warnings)
    ? warnings.filter((code): code is string => typeof code === 'string')
    : [];
};
