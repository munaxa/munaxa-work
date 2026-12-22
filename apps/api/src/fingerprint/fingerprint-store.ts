import type { Transaction } from '@work/kernel';

/**
 * Every statement the fingerprint connector and its admin page run, in one place. Each runs in a
 * transaction already scoped to one company, under the tenant policy (ADR-0030): there is no
 * cross-company read here, and `tenant_id = $1` is said again in every statement as well.
 */

export interface KeyRow {
  readonly id: string;
  readonly name: string;
  readonly work_site_id: string | null;
  readonly secret_digest: string;
  readonly key_hint: string;
  readonly revoked_at: Date | null;
  readonly revoked_by: string | null;
  readonly last_seen_at: Date | null;
  readonly last_seen_version: string | null;
  readonly last_seen_summary: Record<string, unknown> | null;
  readonly created_at: Date;
  readonly created_by: string;
}

export interface UnmatchedRow {
  readonly id: string;
  readonly connector_key_id: string;
  readonly device_number: string;
  readonly name_on_device: string | null;
  readonly first_seen_at: Date;
  readonly last_seen_at: Date;
  readonly punches: number;
  readonly ignored_at: Date | null;
}

const KEY_COLUMNS = `id, name, work_site_id, secret_digest, key_hint, revoked_at, revoked_by,
  last_seen_at, last_seen_version, last_seen_summary, created_at, created_by`;

/** A key that may still be used: not revoked, not removed. */
export const usableKey = async (
  transaction: Transaction,
  keyId: string,
): Promise<KeyRow | undefined> => {
  const rows = await transaction.execute<KeyRow>(
    `select ${KEY_COLUMNS} from attendance_connector_key
      where tenant_id = $1 and id = $2 and revoked_at is null and deleted_at is null`,
    [transaction.tenantId, keyId],
  );
  return rows[0];
};

export const listKeys = (transaction: Transaction): Promise<readonly KeyRow[]> =>
  transaction.execute<KeyRow>(
    `select ${KEY_COLUMNS} from attendance_connector_key
      where tenant_id = $1 and deleted_at is null
      order by revoked_at is not null, created_at desc
      limit 200`,
    [transaction.tenantId],
  );

export const countUsableKeys = async (transaction: Transaction): Promise<number> => {
  const rows = await transaction.execute<{ count: string }>(
    `select count(*)::text as count from attendance_connector_key
      where tenant_id = $1 and revoked_at is null and deleted_at is null`,
    [transaction.tenantId],
  );
  return Number(rows[0]?.count ?? 0);
};

export const insertKey = async (
  transaction: Transaction,
  key: {
    readonly id: string;
    readonly name: string;
    readonly workSiteId: string | undefined;
    readonly digest: string;
    readonly hint: string;
  },
  actor: string,
  now: Date,
): Promise<void> => {
  await transaction.execute(
    `insert into attendance_connector_key
            (id, tenant_id, name, work_site_id, secret_digest, key_hint,
             created_at, created_by, updated_at, updated_by, version)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $7, $8, 1)`,
    [
      key.id,
      transaction.tenantId,
      key.name,
      key.workSiteId ?? null,
      key.digest,
      key.hint,
      now,
      actor,
    ],
  );
};

/** Revokes a key. Answers whether a usable key was found to revoke. */
export const revokeKey = async (
  transaction: Transaction,
  keyId: string,
  actor: string,
  now: Date,
): Promise<boolean> => {
  const rows = await transaction.execute<{ id: string }>(
    `update attendance_connector_key
        set revoked_at = $3, revoked_by = $4, updated_at = $3, updated_by = $4,
            version = version + 1
      where tenant_id = $1 and id = $2 and revoked_at is null and deleted_at is null
      returning id`,
    [transaction.tenantId, keyId, now, actor],
  );
  return rows.length > 0;
};

/** What the connector last said about itself: a version and counts, never a punch. */
export const markSeen = async (
  transaction: Transaction,
  keyId: string,
  seen: { readonly version: string; readonly summary: Readonly<Record<string, unknown>> },
  now: Date,
): Promise<void> => {
  await transaction.execute(
    `update attendance_connector_key
        set last_seen_at = $3, last_seen_version = $4, last_seen_summary = $5::jsonb
      where tenant_id = $1 and id = $2`,
    [transaction.tenantId, keyId, now, seen.version, JSON.stringify(seen.summary)],
  );
};

export const workSiteExists = async (
  transaction: Transaction,
  siteId: string,
): Promise<boolean> => {
  const rows = await transaction.execute<{ id: string }>(
    `select id from attendance_work_site where tenant_id = $1 and id = $2 and deleted_at is null`,
    [transaction.tenantId, siteId],
  );
  return rows.length > 0;
};

// --- Numbers that matched nobody --------------------------------------------------------------

/**
 * Remembers a number that matched nobody. `punches` is how many punches for it the connector is
 * holding right now (it sends them all again each time), so it is replaced, not added to.
 */
/**
 * The most device numbers one key keeps on HR's list (security review L-3): a real site has far
 * fewer; past this, new numbers are not listed (their punches still wait on the connector).
 */
export const MAX_UNMATCHED_PER_KEY = 2000;

export const noteUnmatched = async (
  transaction: Transaction,
  keyId: string,
  number: {
    readonly deviceNumber: string;
    readonly nameOnDevice: string | undefined;
    readonly punches: number | undefined;
  },
  actor: string,
  now: Date,
): Promise<void> => {
  await transaction.execute(
    `insert into attendance_device_unmatched
            (tenant_id, connector_key_id, device_number, name_on_device, first_seen_at,
             last_seen_at, punches, created_at, created_by, updated_at, updated_by, version)
     select $1::uuid, $2::uuid, $3::varchar, $4::varchar, $5::timestamptz, $5::timestamptz,
            coalesce($6::integer, 0), $5::timestamptz, $7::varchar, $5::timestamptz, $7::varchar, 1
      where (select count(*) from attendance_device_unmatched u
              where u.tenant_id = $1 and u.connector_key_id = $2 and u.deleted_at is null) < $8
         or exists (select 1 from attendance_device_unmatched u
                     where u.tenant_id = $1 and u.connector_key_id = $2 and u.device_number = $3)
     on conflict (tenant_id, connector_key_id, device_number) do update
        set name_on_device = coalesce(excluded.name_on_device,
                                      attendance_device_unmatched.name_on_device),
            last_seen_at = excluded.last_seen_at,
            punches = coalesce($6, attendance_device_unmatched.punches),
            deleted_at = null, deleted_by = null,
            updated_at = excluded.updated_at, updated_by = excluded.updated_by,
            version = attendance_device_unmatched.version + 1`,
    [
      transaction.tenantId,
      keyId,
      number.deviceNumber,
      number.nameOnDevice ?? null,
      now,
      number.punches ?? null,
      actor,
      MAX_UNMATCHED_PER_KEY,
    ],
  );
};

/** A number that matches somebody now is no longer HR's to fix. */
export const clearUnmatched = async (
  transaction: Transaction,
  keyId: string,
  deviceNumbers: readonly string[],
): Promise<void> => {
  if (deviceNumbers.length === 0) return;
  await transaction.execute(
    `delete from attendance_device_unmatched
      where tenant_id = $1 and connector_key_id = $2 and device_number = any($3::text[])`,
    [transaction.tenantId, keyId, [...new Set(deviceNumbers)]],
  );
};

/**
 * HR's list: the numbers to fix (seen in the last 30 days) and the numbers HR chose to ignore
 * (kept however old, so an ignore can always be undone).
 */
export const listUnmatched = (transaction: Transaction): Promise<readonly UnmatchedRow[]> =>
  transaction.execute<UnmatchedRow>(
    `select u.id, u.connector_key_id, u.device_number, u.name_on_device, u.first_seen_at,
            u.last_seen_at, u.punches, u.ignored_at
       from attendance_device_unmatched u
      where u.tenant_id = $1 and u.deleted_at is null
        and (u.ignored_at is not null or u.last_seen_at > now() - interval '30 days')
      order by u.ignored_at is not null, u.punches desc, u.last_seen_at desc
      limit 1000`,
    [transaction.tenantId],
  );

/** Of these numbers, the ones HR ignored for this key. */
export const ignoredNumbers = async (
  transaction: Transaction,
  keyId: string,
  deviceNumbers: readonly string[],
): Promise<ReadonlySet<string>> => {
  if (deviceNumbers.length === 0) return new Set();
  const rows = await transaction.execute<{ device_number: string }>(
    `select device_number from attendance_device_unmatched
      where tenant_id = $1 and connector_key_id = $2 and device_number = any($3::text[])
        and ignored_at is not null and deleted_at is null`,
    [transaction.tenantId, keyId, [...new Set(deviceNumbers)]],
  );
  return new Set(rows.map((row) => row.device_number));
};

/**
 * Ignores a listed number, or stops ignoring it. Answers whether the number was on the list.
 * Stopping also restarts its 30 days on the list, so it shows again as a number to fix.
 */
export const setIgnored = async (
  transaction: Transaction,
  id: string,
  ignore: boolean,
  actor: string,
  now: Date,
): Promise<boolean> => {
  const rows = await transaction.execute<{ id: string }>(
    `update attendance_device_unmatched
        set ignored_at = case when $3::boolean then coalesce(ignored_at, $4::timestamptz) end,
            ignored_by = case when $3::boolean then coalesce(ignored_by, $5::varchar) end,
            last_seen_at = case when $3::boolean then last_seen_at
                                else greatest(last_seen_at, $4::timestamptz) end,
            punches = case when $3::boolean then 0 else punches end,
            updated_at = $4::timestamptz, updated_by = $5::varchar, version = version + 1
      where tenant_id = $1 and id = $2 and deleted_at is null
      returning id`,
    [transaction.tenantId, id, ignore, now, actor],
  );
  return rows.length > 0;
};

// --- Punches already in Attendance ------------------------------------------------------------

export interface NearbyEvent {
  readonly kind: string;
  readonly source: string;
  readonly occurred_at: Date;
  readonly device_reference: string | null;
}

/**
 * The live punches of one employment around an instant: what a fingerprint punch is checked
 * against before it is recorded. An event a correction replaced is not live.
 */
export const eventsAround = (
  transaction: Transaction,
  employmentId: string,
  at: Date,
  beforeSeconds: number,
  afterSeconds: number,
): Promise<readonly NearbyEvent[]> =>
  transaction.execute<NearbyEvent>(
    `select e.kind, e.source, e.occurred_at, e.device_reference
       from attendance_time_event e
      where e.tenant_id = $1 and e.employment_id = $2 and e.deleted_at is null
        and e.occurred_at >= $3::timestamptz - make_interval(secs => $4)
        and e.occurred_at <= $3::timestamptz + make_interval(secs => $5)
        and not exists (
          select 1 from attendance_time_event s
           where s.tenant_id = e.tenant_id and s.supersedes_event_id = e.id
             and s.deleted_at is null)
      order by e.occurred_at desc
      limit 50`,
    [transaction.tenantId, employmentId, at, beforeSeconds, afterSeconds],
  );
