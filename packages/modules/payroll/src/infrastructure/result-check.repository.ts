import { auditForInsert } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { ResultCheck, ResultCheckStore } from '../application/result-check-port.js';

/** "Checked" ticks on a pay run's results, in `payroll_result_check`: one row per ticked result. */
export class PostgresResultCheckRepository implements ResultCheckStore {
  public async mark(transaction: Transaction, check: ResultCheck): Promise<void> {
    const audit = auditForInsert(check.checkedAt);
    await transaction.execute(
      `insert into payroll_result_check (tenant_id, payroll_run_id, payroll_result_id, checked_by,
                                         checked_at, created_at, created_by, updated_at,
                                         updated_by, version)
       values ($1, $2, $3, $4, $5, $6, $7, $6, $7, 0)
       on conflict (tenant_id, payroll_result_id) do nothing`,
      [
        transaction.tenantId,
        check.payrollRunId,
        check.payrollResultId,
        check.checkedBy,
        check.checkedAt,
        audit.created_at,
        audit.created_by,
      ],
    );
  }

  public async unmark(transaction: Transaction, payrollResultId: string): Promise<void> {
    await transaction.execute(
      `delete from payroll_result_check where tenant_id = $1 and payroll_result_id = $2`,
      [transaction.tenantId, payrollResultId],
    );
  }

  public async forRun(
    transaction: Transaction,
    payrollRunId: string,
  ): Promise<readonly ResultCheck[]> {
    const rows = await transaction.execute<{
      readonly payroll_result_id: string;
      readonly payroll_run_id: string;
      readonly checked_by: string;
      readonly checked_at: Date;
    }>(
      `select payroll_result_id, payroll_run_id, checked_by, checked_at
         from payroll_result_check
        where tenant_id = $1 and payroll_run_id = $2 and deleted_at is null
        order by checked_at`,
      [transaction.tenantId, payrollRunId],
    );
    return rows.map((row) => ({
      payrollResultId: row.payroll_result_id,
      payrollRunId: row.payroll_run_id,
      checkedBy: row.checked_by,
      checkedAt: new Date(row.checked_at),
    }));
  }
}
