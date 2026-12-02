import { Repository } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { SiteRuleStore, WorkSiteStore } from '../application/attendance-ports.js';
import type { SiteRuleMode, SiteRuleState, WorkSiteState } from '../domain/work-site.js';

import { asCoordinate, asVersion, insertRow } from './row-writer.js';

/**
 * Work sites and site rules, in PostgreSQL (ADR-0084).
 *
 * A tenant has a handful of sites and at most one rule per employment, so both are read whole: the
 * clock-in check needs every active site anyway, and a filter in SQL as well as in `sitesFor` would
 * put the rule in two places. Removal is soft, so "which area applied on the 3rd" stays answerable.
 */

interface WorkSiteRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly name: string;
  readonly latitude: string | number;
  readonly longitude: string | number;
  readonly radius_metres: number | string;
  readonly active: boolean;
  readonly version: number | string;
}

const SITE_COLUMNS = `s.id, s.tenant_id, s.name, s.latitude, s.longitude, s.radius_metres, s.active,
  s.version`;

const toWorkSite = (row: WorkSiteRow): WorkSiteState => ({
  id: row.id,
  tenantId: row.tenant_id,
  name: row.name,
  latitude: asCoordinate(row.latitude) ?? Number.NaN,
  longitude: asCoordinate(row.longitude) ?? Number.NaN,
  radiusMetres: asVersion(row.radius_metres),
  active: row.active,
  version: asVersion(row.version),
});

const siteValues = (state: WorkSiteState) => ({
  name: state.name,
  latitude: state.latitude,
  longitude: state.longitude,
  radius_metres: state.radiusMetres,
  active: state.active,
});

export class WorkSiteRepository
  extends Repository<{ id: string; version: number }>
  implements WorkSiteStore
{
  public constructor() {
    super('attendance_work_site');
  }

  public async byId(transaction: Transaction, id: string): Promise<WorkSiteState | undefined> {
    const rows = await transaction.execute<WorkSiteRow>(
      `select ${SITE_COLUMNS} from attendance_work_site s
        where s.id = $1 and s.tenant_id = $2 and s.deleted_at is null`,
      [id, transaction.tenantId],
    );
    const row = rows[0];

    return row === undefined ? undefined : toWorkSite(row);
  }

  public async all(transaction: Transaction): Promise<readonly WorkSiteState[]> {
    const rows = await transaction.execute<WorkSiteRow>(
      `select ${SITE_COLUMNS} from attendance_work_site s
        where s.tenant_id = $1 and s.deleted_at is null
        order by s.name, s.id`,
      [transaction.tenantId],
    );
    return rows.map(toWorkSite);
  }

  public async insert(transaction: Transaction, state: WorkSiteState): Promise<void> {
    await insertRow(
      transaction,
      this.table,
      { id: state.id, tenant_id: state.tenantId, ...siteValues(state) },
      new Date(),
    );
  }

  public async update(
    transaction: Transaction,
    state: WorkSiteState,
    expected: number,
  ): Promise<void> {
    await this.updateRow(transaction, state.id, expected, siteValues(state));
  }

  public async remove(transaction: Transaction, id: string, expected: number): Promise<void> {
    await this.softDeleteRow(transaction, id, expected);
  }
}

interface SiteRuleRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly employment_id: string;
  readonly mode: string;
  readonly site_id: string | null;
  readonly version: number | string;
}

const RULE_COLUMNS = 'r.id, r.tenant_id, r.employment_id, r.mode, r.site_id, r.version';

const toSiteRule = (row: SiteRuleRow): SiteRuleState => ({
  id: row.id,
  tenantId: row.tenant_id,
  employmentId: row.employment_id,
  mode: row.mode as SiteRuleMode,
  ...(row.site_id === null ? {} : { siteId: row.site_id }),
  version: asVersion(row.version),
});

const ruleValues = (state: SiteRuleState) => ({
  mode: state.mode,
  site_id: state.mode === 'site' ? (state.siteId ?? null) : null,
});

export class SiteRuleRepository
  extends Repository<{ id: string; version: number }>
  implements SiteRuleStore
{
  public constructor() {
    super('attendance_site_rule');
  }

  public async forEmployment(
    transaction: Transaction,
    employmentId: string,
  ): Promise<SiteRuleState | undefined> {
    const rows = await transaction.execute<SiteRuleRow>(
      `select ${RULE_COLUMNS} from attendance_site_rule r
        where r.tenant_id = $1 and r.employment_id = $2 and r.deleted_at is null`,
      [transaction.tenantId, employmentId],
    );
    const row = rows[0];

    return row === undefined ? undefined : toSiteRule(row);
  }

  public async all(transaction: Transaction): Promise<readonly SiteRuleState[]> {
    const rows = await transaction.execute<SiteRuleRow>(
      `select ${RULE_COLUMNS} from attendance_site_rule r
        where r.tenant_id = $1 and r.deleted_at is null
        order by r.employment_id`,
      [transaction.tenantId],
    );
    return rows.map(toSiteRule);
  }

  public async insert(transaction: Transaction, state: SiteRuleState): Promise<void> {
    await insertRow(
      transaction,
      this.table,
      {
        id: state.id,
        tenant_id: state.tenantId,
        employment_id: state.employmentId,
        ...ruleValues(state),
      },
      new Date(),
    );
  }

  public async update(
    transaction: Transaction,
    state: SiteRuleState,
    expected: number,
  ): Promise<void> {
    await this.updateRow(transaction, state.id, expected, ruleValues(state));
  }

  public async remove(transaction: Transaction, id: string, expected: number): Promise<void> {
    await this.softDeleteRow(transaction, id, expected);
  }
}
