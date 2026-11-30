import { auditForInsert } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { StatutoryProfileStore } from '../application/payroll-ports.js';
import type { StatutoryProfileFacts, StatutoryProfileRecord } from '../domain/statutory-profile.js';

/**
 * `payroll_statutory_profile`: one row per recorded version, never updated, never deleted.
 *
 * The database refuses an update or a delete (a trigger), and the unique index on
 * (tenant, employment, country, version) is what makes two concurrent writers who read the same
 * version produce one new version and one refusal rather than two rows claiming to be current.
 */

interface StatutoryProfileRow {
  readonly employment_id: string;
  readonly country_code: string;
  readonly profile_version: number;
  readonly profile: Readonly<Record<string, unknown>>;
  readonly recorded_at: Date;
  readonly recorded_by: string;
}

const recordOf = (row: StatutoryProfileRow): StatutoryProfileRecord => ({
  employmentId: row.employment_id,
  countryCode: row.country_code,
  profileVersion: row.profile_version,
  profile: row.profile,
  recordedAt: row.recorded_at,
  recordedBy: row.recorded_by,
});

export class PostgresStatutoryProfileRepository implements StatutoryProfileStore {
  public async current(
    transaction: Transaction,
    employmentId: string,
    countryCode: string,
  ): Promise<StatutoryProfileRecord | undefined> {
    const rows = await transaction.execute<StatutoryProfileRow>(
      `select employment_id, country_code, profile_version, profile, recorded_at, recorded_by
         from payroll_statutory_profile
         where tenant_id = $1 and employment_id = $2 and country_code = $3 and deleted_at is null
         order by profile_version desc
         limit 1`,
      [transaction.tenantId, employmentId, countryCode],
    );

    return rows[0] === undefined ? undefined : recordOf(rows[0]);
  }

  /** The latest version per employment and country, for a whole batch in one statement. */
  public async currentFor(
    transaction: Transaction,
    employmentIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly StatutoryProfileFacts[]>> {
    if (employmentIds.length === 0) return new Map();

    const rows = await transaction.execute<StatutoryProfileRow>(
      `select distinct on (employment_id, country_code)
              employment_id, country_code, profile_version, profile, recorded_at, recorded_by
         from payroll_statutory_profile
         where tenant_id = $1 and employment_id = any($2::uuid[]) and deleted_at is null
         order by employment_id, country_code, profile_version desc`,
      [transaction.tenantId, employmentIds],
    );
    const byEmployment = new Map<string, StatutoryProfileFacts[]>();

    for (const row of rows) {
      const facts: StatutoryProfileFacts = {
        countryCode: row.country_code,
        profileVersion: row.profile_version,
        profile: row.profile,
      };
      byEmployment.set(row.employment_id, [...(byEmployment.get(row.employment_id) ?? []), facts]);
    }
    return byEmployment;
  }

  public async append(transaction: Transaction, record: StatutoryProfileRecord): Promise<boolean> {
    const audit = auditForInsert(record.recordedAt);
    const rows = await transaction.execute<{ readonly id: string }>(
      `insert into payroll_statutory_profile
         (tenant_id, employment_id, country_code, profile_version, profile, recorded_at,
          recorded_by, created_at, created_by, updated_at, updated_by, version)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       on conflict (tenant_id, employment_id, country_code, profile_version) do nothing
       returning id`,
      [
        transaction.tenantId,
        record.employmentId,
        record.countryCode,
        record.profileVersion,
        JSON.stringify(record.profile),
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
