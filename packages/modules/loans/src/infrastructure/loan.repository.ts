import { auditForInsert, auditForUpdate } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { LoanKind, LoanRecord, LoanState } from '../domain/loan.js';
import type { LoanFilter, LoanStore } from '../application/loans-ports.js';

/** The `loan` table. Every statement binds the tenant; row-level security filters again. */

interface LoanRow {
  readonly id: string;
  readonly employment_id: string;
  readonly kind: string;
  readonly currency_code: string;
  readonly currency_exponent: number;
  readonly amount_minor: string;
  readonly instalment_count: number;
  readonly instalment_minor: string;
  readonly first_period: string;
  readonly note: string | null;
  readonly state: string;
  readonly cancelled_at: Date | null;
  readonly cancelled_by: string | null;
  readonly cancel_reason: string | null;
  readonly created_at: Date;
  readonly created_by: string;
  readonly version: number;
}

const COLUMNS = `id, employment_id, kind, currency_code, currency_exponent,
  amount_minor::text as amount_minor, instalment_count, instalment_minor::text as instalment_minor,
  to_char(first_period, 'YYYY-MM') as first_period, note, state, cancelled_at, cancelled_by,
  cancel_reason, created_at, created_by, version`;

const stateOf = (row: LoanRow): LoanRecord => ({
  loanId: row.id,
  employmentId: row.employment_id,
  kind: row.kind as LoanKind,
  amount: {
    amountMinor: BigInt(row.amount_minor),
    currencyCode: row.currency_code,
    currencyExponent: Number(row.currency_exponent),
  },
  instalmentCount: Number(row.instalment_count),
  instalmentMinor: BigInt(row.instalment_minor),
  firstPeriod: row.first_period,
  ...(row.note === null ? {} : { note: row.note }),
  state: row.state as LoanState,
  recordedAt: row.created_at,
  recordedBy: row.created_by,
  ...(row.cancelled_at === null ? {} : { cancelledAt: row.cancelled_at }),
  ...(row.cancelled_by === null ? {} : { cancelledBy: row.cancelled_by }),
  ...(row.cancel_reason === null ? {} : { cancelReason: row.cancel_reason }),
  version: Number(row.version),
});

export class PostgresLoanRepository implements LoanStore {
  public async insert(transaction: Transaction, loan: LoanRecord): Promise<void> {
    const audit = auditForInsert(loan.recordedAt);
    await transaction.execute(
      `insert into loan (id, tenant_id, employment_id, kind, currency_code, currency_exponent,
                         amount_minor, instalment_count, instalment_minor, first_period, note,
                         state, created_at, created_by, updated_at, updated_by, version)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, ($10 || '-01')::date, $11, 'active',
               $12, $13, $12, $13, $14)`,
      [
        loan.loanId,
        transaction.tenantId,
        loan.employmentId,
        loan.kind,
        loan.amount.currencyCode,
        loan.amount.currencyExponent,
        loan.amount.amountMinor.toString(),
        loan.instalmentCount,
        loan.instalmentMinor.toString(),
        loan.firstPeriod,
        loan.note ?? null,
        audit.created_at,
        audit.created_by,
        loan.version,
      ],
    );
  }

  public async byId(transaction: Transaction, loanId: string): Promise<LoanRecord | undefined> {
    const rows = await transaction.execute<LoanRow>(
      `select ${COLUMNS} from loan where tenant_id = $1 and id = $2 and deleted_at is null`,
      [transaction.tenantId, loanId],
    );
    return rows[0] === undefined ? undefined : stateOf(rows[0]);
  }

  public async holdFinalizeLock(transaction: Transaction): Promise<void> {
    // The same key as Payroll's finalize (paid-claims.query.ts).
    await transaction.execute(`select pg_advisory_xact_lock(hashtext($1))`, [
      `payroll-finalize:${transaction.tenantId}`,
    ]);
  }

  public async cancel(
    transaction: Transaction,
    loan: LoanRecord,
    cancellation: { readonly at: Date; readonly by: string; readonly reason: string },
  ): Promise<boolean> {
    const audit = auditForUpdate(cancellation.at);
    const rows = await transaction.execute<{ readonly id: string }>(
      `update loan set state = 'cancelled', cancelled_at = $3, cancelled_by = $4,
                       cancel_reason = $5, updated_at = $6, updated_by = $7, version = version + 1
        where tenant_id = $1 and id = $2 and version = $8 and state = 'active'
          and deleted_at is null
       returning id`,
      [
        transaction.tenantId,
        loan.loanId,
        cancellation.at,
        cancellation.by,
        cancellation.reason,
        audit.updated_at,
        audit.updated_by,
        loan.version,
      ],
    );
    return rows.length === 1;
  }

  public async page(
    transaction: Transaction,
    filter: LoanFilter,
    page: { readonly limit: number; readonly offset: number },
  ): Promise<{ readonly items: readonly LoanRecord[]; readonly total: number }> {
    const where = `tenant_id = $1 and deleted_at is null
      and ($2::uuid is null or employment_id = $2::uuid)
      and ($3::text is null or state = $3::text)`;
    const parameters = [transaction.tenantId, filter.employmentId ?? null, filter.state ?? null];
    const [rows, counted] = await Promise.all([
      transaction.execute<LoanRow>(
        `select ${COLUMNS} from loan where ${where}
          order by created_at desc, id desc limit $4 offset $5`,
        [...parameters, page.limit, page.offset],
      ),
      transaction.execute<{ readonly total: string }>(
        `select count(*)::text as total from loan where ${where}`,
        parameters,
      ),
    ]);
    return { items: rows.map(stateOf), total: Number(counted[0]?.total ?? 0) };
  }

  public async activeFor(
    transaction: Transaction,
    employmentIds: readonly string[],
    month: string,
  ): Promise<readonly LoanRecord[]> {
    if (employmentIds.length === 0) return [];
    const rows = await transaction.execute<LoanRow>(
      `select ${COLUMNS} from loan
        where tenant_id = $1 and deleted_at is null and state = 'active'
          and employment_id = any($2::uuid[]) and first_period <= ($3 || '-01')::date
        order by id`,
      [transaction.tenantId, [...employmentIds], month],
    );
    return rows.map(stateOf);
  }
}
