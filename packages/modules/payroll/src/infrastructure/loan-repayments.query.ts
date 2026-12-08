import type { Transaction } from '@work/kernel';

import type { LoanRepayment, LoansOnRun } from '../application/loan-repayment-port.js';

/**
 * What Payroll has taken for loans (8 Dec 2026): the loan lines of finalized runs that were not
 * reversed. This is the only place a repayment exists; Loans asks for it rather than storing one.
 */
export const loanRepayments = async (
  transaction: Transaction,
  loanIds: readonly string[],
): Promise<readonly LoanRepayment[]> => {
  if (loanIds.length === 0) return [];
  const rows = await transaction.execute<{
    readonly loan_id: string;
    readonly payroll_run_id: string;
    readonly period_start: string;
    readonly period_end: string;
    readonly amount_minor: string;
    readonly currency_code: string;
    readonly currency_exponent: number;
    readonly finalized_at: Date;
  }>(
    `select l.source_reference as loan_id, l.payroll_run_id,
            to_char(p.period_start, 'YYYY-MM-DD') as period_start,
            to_char(p.period_end, 'YYYY-MM-DD') as period_end,
            l.amount_minor::text as amount_minor, l.currency_code, l.currency_exponent,
            r.finalized_at
       from payroll_deduction_line l
       join payroll_run r on r.tenant_id = l.tenant_id and r.id = l.payroll_run_id
       join payroll_period p on p.tenant_id = r.tenant_id and p.id = r.payroll_period_id
      where l.tenant_id = $1 and l.deleted_at is null and l.deduction_source = 'loan_advance'
        and l.source_reference = any($2::text[]) and l.amount_minor > 0
        and r.finalized_at is not null and r.reversed_at is null and r.deleted_at is null
      order by p.period_start, r.finalized_at`,
    [transaction.tenantId, [...loanIds]],
  );
  return rows.map((row) => ({
    loanId: row.loan_id,
    payrollRunId: row.payroll_run_id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    amountMinor: BigInt(row.amount_minor),
    currencyCode: row.currency_code,
    currencyExponent: Number(row.currency_exponent),
    finalizedAt: row.finalized_at,
  }));
};

/**
 * The loans on this run's lines whose repayments moved since the run was captured: another run was
 * finalized for them in between, so this run could take more than is owed. Finalizing refuses
 * (the same guard as overtime, review N-2), and a recalculation picks up the new balance. Runs
 * after `claimsPaidElsewhere`, which took the tenant's finalize lock.
 */
export const loansMovedSinceCapture = async (
  transaction: Transaction,
  payrollRunId: string,
): Promise<readonly string[]> => {
  const rows = await transaction.execute<{ readonly loan_id: string }>(
    `with mine as (
       select distinct l.source_reference as loan_id,
              (l.detail -> 'loan' ->> 'repaidBeforeMinor')::numeric as repaid_before
         from payroll_deduction_line l
        where l.tenant_id = $1 and l.payroll_run_id = $2::uuid and l.deleted_at is null
          and l.deduction_source = 'loan_advance' and l.source_reference is not null
     )
     select m.loan_id
       from mine m
       left join lateral (
         select coalesce(sum(o.amount_minor), 0)::numeric as repaid
           from payroll_deduction_line o
           join payroll_run r on r.tenant_id = o.tenant_id and r.id = o.payroll_run_id
          where o.tenant_id = $1 and o.payroll_run_id <> $2::uuid and o.deleted_at is null
            and o.deduction_source = 'loan_advance' and o.source_reference = m.loan_id
            and r.finalized_at is not null and r.reversed_at is null and r.deleted_at is null
       ) now on true
      where m.repaid_before is distinct from now.repaid
      order by m.loan_id`,
    [transaction.tenantId, payrollRunId],
  );
  return rows.map((row) => row.loan_id);
};

/** The loans this run takes an instalment for (security review L-1: rechecked at finalize). */
export const loansOnRun = async (
  transaction: Transaction,
  payrollRunId: string,
): Promise<LoansOnRun> => {
  const rows = await transaction.execute<{
    readonly loan_id: string | null;
    readonly employment_id: string | null;
    readonly period_start: string;
    readonly period_end: string;
  }>(
    `select distinct l.source_reference as loan_id, l.employment_id,
            to_char(p.period_start, 'YYYY-MM-DD') as period_start,
            to_char(p.period_end, 'YYYY-MM-DD') as period_end
       from payroll_run r
       join payroll_period p on p.tenant_id = r.tenant_id and p.id = r.payroll_period_id
       left join payroll_deduction_line l
         on l.tenant_id = r.tenant_id and l.payroll_run_id = r.id and l.deleted_at is null
        and l.deduction_source = 'loan_advance' and l.source_reference is not null
        and l.amount_minor > 0
      where r.tenant_id = $1 and r.id = $2::uuid
      order by 1`,
    [transaction.tenantId, payrollRunId],
  );
  const first = rows[0];
  return {
    period: { periodStart: first?.period_start ?? '', periodEnd: first?.period_end ?? '' },
    loans: rows.flatMap((row) =>
      row.loan_id === null || row.employment_id === null
        ? []
        : [{ loanId: row.loan_id, employmentId: row.employment_id }],
    ),
  };
};
