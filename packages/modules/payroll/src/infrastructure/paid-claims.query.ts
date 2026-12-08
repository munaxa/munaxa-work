import type { Transaction } from '@work/kernel';

/**
 * The overtime claim ids already paid to these employments: on lines of finalized runs that were
 * not reversed (security review L-1, 8 Dec 2026). Read from the line's own detail, where the
 * country pack named the claims it priced.
 */
export const paidClaimIds = async (
  transaction: Transaction,
  employmentIds: readonly string[],
): Promise<ReadonlyMap<string, ReadonlySet<string>>> => {
  if (employmentIds.length === 0) return new Map();
  const rows = await transaction.execute<{ employment_id: string; claim_id: string }>(
    `select distinct l.employment_id, c.claim_id
         from payroll_earning_line l
         join payroll_run r on r.tenant_id = l.tenant_id and r.id = l.payroll_run_id
         cross join lateral jsonb_array_elements_text(
           case when jsonb_typeof(l.detail -> 'statutory' -> 'claimIds') = 'array'
                then l.detail -> 'statutory' -> 'claimIds' else '[]'::jsonb end
         ) as c(claim_id)
         where l.tenant_id = $1 and l.employment_id = any($2::uuid[]) and l.deleted_at is null
           and l.earning_source = 'country_rule'
           and r.finalized_at is not null and r.reversed_at is null and r.deleted_at is null`,
    [transaction.tenantId, [...employmentIds]],
  );
  const out = new Map<string, Set<string>>();
  for (const row of rows) {
    const seen = out.get(row.employment_id) ?? new Set<string>();
    seen.add(row.claim_id);
    out.set(row.employment_id, seen);
  }
  return out;
};

/**
 * The overtime claim ids on this run's lines that a finalized, unreversed run has already paid
 * (security review N-2, 8 Dec 2026): two runs calculated before either was finalized could both
 * carry a late claim. Finalizing re-checks here and refuses.
 *
 * It first takes a transaction-scoped lock for the tenant's finalizations, so two runs finalized at
 * the same moment are checked one after the other and the second sees the first's lines.
 */
export const claimsPaidElsewhere = async (
  transaction: Transaction,
  payrollRunId: string,
): Promise<readonly string[]> => {
  await transaction.execute(`select pg_advisory_xact_lock(hashtext($1))`, [
    `payroll-finalize:${transaction.tenantId}`,
  ]);
  const rows = await transaction.execute<{ claim_id: string }>(
    `with mine as (
       select l.employment_id, c.claim_id
         from payroll_earning_line l
         cross join lateral jsonb_array_elements_text(
           case when jsonb_typeof(l.detail -> 'statutory' -> 'claimIds') = 'array'
                then l.detail -> 'statutory' -> 'claimIds' else '[]'::jsonb end
         ) as c(claim_id)
        where l.tenant_id = $1 and l.payroll_run_id = $2::uuid and l.deleted_at is null
          and l.earning_source = 'country_rule'
     )
     select distinct m.claim_id
       from mine m
       join payroll_earning_line o
         on o.tenant_id = $1 and o.employment_id = m.employment_id
        and o.payroll_run_id <> $2::uuid and o.deleted_at is null
        and o.earning_source = 'country_rule'
        and jsonb_typeof(o.detail -> 'statutory' -> 'claimIds') = 'array'
        and (o.detail -> 'statutory' -> 'claimIds') @> jsonb_build_array(m.claim_id)
       join payroll_run r on r.tenant_id = o.tenant_id and r.id = o.payroll_run_id
      where r.finalized_at is not null and r.reversed_at is null and r.deleted_at is null
      order by m.claim_id`,
    [transaction.tenantId, payrollRunId],
  );
  return rows.map((row) => row.claim_id);
};
