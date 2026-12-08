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
