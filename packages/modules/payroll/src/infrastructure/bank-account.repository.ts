import { auditForInsert } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { BankAccountRecord, BankAccountStore } from '../application/bank-account-port.js';

/**
 * `payroll_bank_account`: one row per recorded version, never updated, never deleted (a trigger
 * refuses both). The unique index on (tenant, employment, version) turns two people saving from
 * the same version into one new version and one refusal.
 */

interface BankAccountRow {
  readonly employment_id: string;
  readonly account_version: number;
  readonly iban: string;
  readonly account_holder: string;
  readonly bank_name: string | null;
  readonly branch_name: string | null;
  readonly account_number: string | null;
  readonly recorded_at: Date;
  readonly recorded_by: string;
}

const COLUMNS = `employment_id, account_version, iban, account_holder, bank_name, branch_name,
                 account_number, recorded_at, recorded_by`;

const recordOf = (row: BankAccountRow): BankAccountRecord => ({
  employmentId: row.employment_id,
  accountVersion: row.account_version,
  iban: row.iban,
  accountHolder: row.account_holder,
  ...(row.bank_name === null ? {} : { bankName: row.bank_name }),
  ...(row.branch_name === null ? {} : { branchName: row.branch_name }),
  ...(row.account_number === null ? {} : { accountNumber: row.account_number }),
  recordedAt: row.recorded_at,
  recordedBy: row.recorded_by,
});

export class PostgresBankAccountRepository implements BankAccountStore {
  public async current(
    transaction: Transaction,
    employmentId: string,
  ): Promise<BankAccountRecord | undefined> {
    const rows = await transaction.execute<BankAccountRow>(
      `select ${COLUMNS} from payroll_bank_account
        where tenant_id = $1 and employment_id = $2 and deleted_at is null
        order by account_version desc limit 1`,
      [transaction.tenantId, employmentId],
    );
    return rows[0] === undefined ? undefined : recordOf(rows[0]);
  }

  public async currentFor(
    transaction: Transaction,
    employmentIds: readonly string[],
  ): Promise<ReadonlyMap<string, BankAccountRecord>> {
    if (employmentIds.length === 0) return new Map();
    const rows = await transaction.execute<BankAccountRow>(
      `select distinct on (employment_id) ${COLUMNS} from payroll_bank_account
        where tenant_id = $1 and employment_id = any($2::uuid[]) and deleted_at is null
        order by employment_id, account_version desc`,
      [transaction.tenantId, [...employmentIds]],
    );
    return new Map(rows.map((row) => [row.employment_id, recordOf(row)]));
  }

  public async history(
    transaction: Transaction,
    employmentId: string,
  ): Promise<readonly BankAccountRecord[]> {
    const rows = await transaction.execute<BankAccountRow>(
      `select ${COLUMNS} from payroll_bank_account
        where tenant_id = $1 and employment_id = $2 and deleted_at is null
        order by account_version desc limit 50`,
      [transaction.tenantId, employmentId],
    );
    return rows.map(recordOf);
  }

  public async append(transaction: Transaction, record: BankAccountRecord): Promise<boolean> {
    const audit = auditForInsert(record.recordedAt);
    const rows = await transaction.execute<{ readonly id: string }>(
      `insert into payroll_bank_account
         (tenant_id, employment_id, account_version, iban, account_holder, bank_name, branch_name,
          account_number, recorded_at, recorded_by, created_at, created_by, updated_at, updated_by,
          version)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       on conflict (tenant_id, employment_id, account_version) do nothing
       returning id`,
      [
        transaction.tenantId,
        record.employmentId,
        record.accountVersion,
        record.iban,
        record.accountHolder,
        record.bankName ?? null,
        record.branchName ?? null,
        record.accountNumber ?? null,
        record.recordedAt,
        record.recordedBy,
        audit.created_at,
        audit.created_by,
        audit.updated_at,
        audit.updated_by,
        audit.version,
      ],
    );
    return rows.length === 1;
  }
}
