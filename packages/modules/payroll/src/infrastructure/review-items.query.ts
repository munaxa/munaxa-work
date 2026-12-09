import type { Transaction } from '@work/kernel';

import type { ReviewItem, ReviewStore } from '../application/review-items.js';

/**
 * The review codes on a run's lines, one row per result (independent payroll audit 9 Dec, finding
 * 11). Reads the codes a country pack wrote under `detail -> 'statutory' -> 'warnings'` on both line
 * tables, so a review code on an overtime or leave-payout line is listed as well as one on a
 * deduction. RLS scopes it to the tenant like every other read here; the `tenant_id` predicate is
 * the index's leading column.
 */
export class PostgresReviewItemsQuery implements ReviewStore {
  public async itemsForRun(
    transaction: Transaction,
    payrollRunId: string,
  ): Promise<readonly ReviewItem[]> {
    const rows = await transaction.execute<{
      readonly payroll_result_id: string;
      readonly employment_id: string;
      readonly codes: readonly string[];
    }>(
      `with lines as (
         select payroll_result_id, employment_id, detail from payroll_earning_line
          where tenant_id = $1 and payroll_run_id = $2 and deleted_at is null
         union all
         select payroll_result_id, employment_id, detail from payroll_deduction_line
          where tenant_id = $1 and payroll_run_id = $2 and deleted_at is null
       )
       select l.payroll_result_id, l.employment_id,
              array_agg(distinct c.code order by c.code) as codes
         from lines l
         cross join lateral jsonb_array_elements_text(
           case when jsonb_typeof(l.detail -> 'statutory' -> 'warnings') = 'array'
                then l.detail -> 'statutory' -> 'warnings' else '[]'::jsonb end
         ) as c(code)
        group by l.payroll_result_id, l.employment_id
        order by l.employment_id`,
      [transaction.tenantId, payrollRunId],
    );
    return rows.map((row) => ({
      payrollResultId: row.payroll_result_id,
      employmentId: row.employment_id,
      codes: [...row.codes],
    }));
  }
}
