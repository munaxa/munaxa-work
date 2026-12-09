import { success, type Query, type QueryHandler } from '@work/kernel';

import { notFound } from './payroll-context.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';
import { reviewDigestOf, type ReviewItem } from './review-port.js';

/** The run's review list for approval (independent audit 9 Dec, finding 11); see `review-port.ts`. */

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
