import { auditForInsert } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type {
  ProvidentFundRecord,
  ProvidentFundStore,
  ProvidentMemberRecord,
} from '../application/provident-fund-port.js';
import type { ProvidentFundBase } from '../domain/payroll-vocabulary.js';

/**
 * `payroll_provident_fund` and `payroll_provident_member` (ADR-0100): one row per recorded
 * version, never updated, never deleted (a trigger refuses both). The unique indexes turn two
 * people saving from the same version into one new version and one refusal.
 */

interface FundRow {
  readonly fund_version: number;
  readonly employee_basis_points: number;
  readonly employer_basis_points: number;
  readonly base: string;
  readonly effective_from: string;
  readonly recorded_at: Date;
  readonly recorded_by: string;
}

interface MemberRow {
  readonly employment_id: string;
  readonly member_version: number;
  readonly joined_on: string;
  readonly left_on: string | null;
  readonly recorded_at: Date;
  readonly recorded_by: string;
}

const FUND_COLUMNS = `fund_version, employee_basis_points, employer_basis_points, base,
                      to_char(effective_from, 'YYYY-MM-DD') as effective_from, recorded_at,
                      recorded_by`;
const MEMBER_COLUMNS = `employment_id, member_version, to_char(joined_on, 'YYYY-MM-DD') as joined_on,
                        to_char(left_on, 'YYYY-MM-DD') as left_on, recorded_at, recorded_by`;

const fundOf = (row: FundRow): ProvidentFundRecord => ({
  fundVersion: row.fund_version,
  employeeBasisPoints: row.employee_basis_points,
  employerBasisPoints: row.employer_basis_points,
  base: row.base as ProvidentFundBase,
  effectiveFrom: row.effective_from,
  recordedAt: row.recorded_at,
  recordedBy: row.recorded_by,
});

const memberOf = (row: MemberRow): ProvidentMemberRecord => ({
  employmentId: row.employment_id,
  memberVersion: row.member_version,
  joinedOn: row.joined_on,
  ...(row.left_on === null ? {} : { leftOn: row.left_on }),
  recordedAt: row.recorded_at,
  recordedBy: row.recorded_by,
});

export class PostgresProvidentFundRepository implements ProvidentFundStore {
  public async fundHistory(transaction: Transaction): Promise<readonly ProvidentFundRecord[]> {
    const rows = await transaction.execute<FundRow>(
      `select ${FUND_COLUMNS} from payroll_provident_fund
        where tenant_id = $1 and deleted_at is null
        order by fund_version desc limit 100`,
      [transaction.tenantId],
    );
    return rows.map(fundOf);
  }

  public async appendFund(transaction: Transaction, record: ProvidentFundRecord): Promise<boolean> {
    const audit = auditForInsert(record.recordedAt);
    const rows = await transaction.execute<{ readonly id: string }>(
      `insert into payroll_provident_fund
         (tenant_id, fund_version, employee_basis_points, employer_basis_points, base,
          effective_from, recorded_at, recorded_by, created_at, created_by, updated_at,
          updated_by, version)
       values ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11, $12, $13)
       on conflict (tenant_id, fund_version) do nothing
       returning id`,
      [
        transaction.tenantId,
        record.fundVersion,
        record.employeeBasisPoints,
        record.employerBasisPoints,
        record.base,
        record.effectiveFrom,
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

  public async membersFor(
    transaction: Transaction,
    employmentIds: readonly string[],
  ): Promise<ReadonlyMap<string, ProvidentMemberRecord>> {
    if (employmentIds.length === 0) return new Map();
    const rows = await transaction.execute<MemberRow>(
      `select distinct on (employment_id) ${MEMBER_COLUMNS} from payroll_provident_member
        where tenant_id = $1 and employment_id = any($2::uuid[]) and deleted_at is null
        order by employment_id, member_version desc`,
      [transaction.tenantId, [...employmentIds]],
    );
    return new Map(rows.map((row) => [row.employment_id, memberOf(row)]));
  }

  public async membershipHistory(
    transaction: Transaction,
    employmentIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly ProvidentMemberRecord[]>> {
    if (employmentIds.length === 0) return new Map();
    const rows = await transaction.execute<MemberRow>(
      `select ${MEMBER_COLUMNS} from payroll_provident_member
        where tenant_id = $1 and employment_id = any($2::uuid[]) and deleted_at is null
        order by employment_id, member_version desc`,
      [transaction.tenantId, [...employmentIds]],
    );
    const out = new Map<string, ProvidentMemberRecord[]>();
    for (const row of rows) {
      const list = out.get(row.employment_id) ?? [];
      list.push(memberOf(row));
      out.set(row.employment_id, list);
    }
    return out;
  }

  public async members(
    transaction: Transaction,
    limit: number,
  ): Promise<readonly ProvidentMemberRecord[]> {
    const rows = await transaction.execute<MemberRow>(
      `select * from (
         select distinct on (employment_id) ${MEMBER_COLUMNS} from payroll_provident_member
          where tenant_id = $1 and deleted_at is null
          order by employment_id, member_version desc
       ) latest order by joined_on desc, employment_id limit $2`,
      [transaction.tenantId, limit],
    );
    return rows.map(memberOf);
  }

  public async memberChanges(
    transaction: Transaction,
    limit: number,
  ): Promise<readonly ProvidentMemberRecord[]> {
    const rows = await transaction.execute<MemberRow>(
      `select ${MEMBER_COLUMNS} from payroll_provident_member
        where tenant_id = $1 and deleted_at is null
        order by recorded_at desc, employment_id, member_version desc limit $2`,
      [transaction.tenantId, limit],
    );
    return rows.map(memberOf);
  }

  public async appendMember(
    transaction: Transaction,
    record: ProvidentMemberRecord,
  ): Promise<boolean> {
    const audit = auditForInsert(record.recordedAt);
    const rows = await transaction.execute<{ readonly id: string }>(
      `insert into payroll_provident_member
         (tenant_id, employment_id, member_version, joined_on, left_on, recorded_at, recorded_by,
          created_at, created_by, updated_at, updated_by, version)
       values ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, $10, $11, $12)
       on conflict (tenant_id, employment_id, member_version) do nothing
       returning id`,
      [
        transaction.tenantId,
        record.employmentId,
        record.memberVersion,
        record.joinedOn,
        record.leftOn ?? null,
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
