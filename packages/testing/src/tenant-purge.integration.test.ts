import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Deleting a cancelled cloud customer's Work data (20 Dec 2026), called as the deletion task calls
 * it: as the owner role, with the deployed runtime grant file applied verbatim, so that the runtime
 * role `work_app` is proved unable to close or purge anything (security review 20 Dec, M-2, L-1).
 *
 * It proves that `app_close_tenant` makes the company unreachable at once, that `app_purge_tenant`
 * refuses until an hour after the closure, then deletes every row of that tenant (records the
 * immutability triggers protect included), its memberships and the workforce users who belong to
 * no other company, and nothing of any other tenant; and that the triggers still protect every
 * finished record outside that one purge, for the runtime too.
 */

const CONNECTION = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const RUNTIME = 'work_app';
const PASSWORD = 'probe';
const ISSUER = 'https://identity.tenant-purge-test.invalid';
const GRANTS = fileURLToPath(new URL('../../../deploy/aws/runtime-grants.sql', import.meta.url));

const stamp = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
const person = (suffix: string): string => `tenant-purge-${stamp}-${suffix}`;
const org = (suffix: string): string => `org-purge-${stamp}-${suffix}`;
const ACTOR = `cloud-deletion:${stamp}`;

if (CONNECTION === undefined && process.env.CI !== undefined) {
  throw new Error('Tenant purge tests require a database. Set TEST_DATABASE_URL.');
}

const describeWithDatabase = CONNECTION === undefined ? describe.skip : describe;

describeWithDatabase('deleting a cancelled customer (app_close_tenant, app_purge_tenant)', () => {
  let admin: Client;
  let runtime: Client;
  let gone: string;
  let kept: string;
  const shared = person('shared');
  const lonely = person('lonely');
  const other = person('other');

  const setUp = async (organisation: string, owner: string): Promise<string> => {
    const row = (
      await runtime.query<{ tenant_id: string; outcome: string }>(
        'select tenant_id, outcome from app_set_up_cloud_tenant($1, $2, $3, $4)',
        [ISSUER, organisation, owner, `cloud-setup:${stamp}`],
      )
    ).rows[0];
    if (row?.outcome !== 'created') throw new Error(`set up: ${String(row?.outcome)}`);
    return row.tenant_id;
  };

  /** Adds a member, a person, an employment and an (unchangeable) clock-in to a tenant. */
  const fill = async (tenant: string, member: string, number: string): Promise<void> => {
    await admin.query('begin');
    try {
      await admin.query("select set_config('app.tenant_id', $1, true)", [tenant]);
      // A person Work already knows keeps their workforce user (one account, many companies).
      const known = (
        await admin.query<{ workforce_user_id: string }>(
          'select workforce_user_id from app_memberships_of($1) limit 1',
          [member],
        )
      ).rows[0]?.workforce_user_id;
      const user =
        known ??
        (
          await admin.query<{ id: string }>(
            `insert into workforce_user (id, platform_user_id, status, created_at, created_by,
                                         updated_at, updated_by, version)
             values (app_uuid_v7(), $1, 'active', now(), 'test', now(), 'test', 1)
             returning id`,
            [member],
          )
        ).rows[0]?.id;
      await admin.query(
        `insert into tenant_membership (id, tenant_id, workforce_user_id, status, joined_at,
                                        created_at, created_by, updated_at, updated_by, version)
         values (app_uuid_v7(), $1, $2, 'active', now(), now(), 'test', now(), 'test', 1)
`,
        [tenant, user],
      );
      const personId = (
        await admin.query<{ id: string }>(
          `insert into person (tenant_id, person_number, status, created_at, created_by,
                               updated_at, updated_by, version)
           values ($1, $2, 'active', now(), 'test', now(), 'test', 1) returning id`,
          [tenant, number],
        )
      ).rows[0]?.id;
      const employment = (
        await admin.query<{ id: string }>(
          `insert into employment (tenant_id, person_id, employment_number, status,
                                   employment_type_code, original_hire_date, start_date,
                                   created_at, created_by, updated_at, updated_by, version)
           values ($1, $2, $3, 'active', 'permanent', '2026-01-01', '2026-01-01',
                   now(), 'test', now(), 'test', 1) returning id`,
          [tenant, personId, number],
        )
      ).rows[0]?.id;
      await admin.query(
        `insert into attendance_time_event (tenant_id, employment_id, kind, source, event_key,
                                            occurred_at, reported_at, received_at,
                                            clock_skew_seconds, captured_offline, zone,
                                            attendance_date, created_at, created_by,
                                            updated_at, updated_by, version)
         values ($1, $2, 'clock_in', 'web', $3, now(), now(), now(), 0, false, 'Asia/Amman',
                 current_date, now(), 'test', now(), 'test', 1)`,
        [tenant, employment, `${number}-in`],
      );
      await admin.query('commit');
    } catch (error) {
      await admin.query('rollback');
      throw error;
    }
  };

  /** Rows of a tenant in a table, read with that tenant in context. */
  const count = async (tenant: string, table: string): Promise<number> => {
    await admin.query('begin');
    try {
      await admin.query("select set_config('app.tenant_id', $1, true)", [tenant]);
      const rows = await admin.query<{ n: string }>(
        `select count(*)::text as n from ${table} where tenant_id = $1`,
        [tenant],
      );
      return Number(rows.rows[0]?.n ?? 0);
    } finally {
      await admin.query('commit');
    }
  };

  const users = async (platformUserId: string): Promise<number> =>
    Number(
      (
        await admin.query<{ n: string }>('select count(*)::text as n from app_memberships_of($1)', [
          platformUserId,
        ])
      ).rows[0]?.n ?? 0,
    );

  const purge = async (tenant: string) =>
    (
      await admin.query<{ outcome: string; rows_purged: string }>(
        'select outcome, rows_purged::text from app_purge_tenant($1)',
        [tenant],
      )
    ).rows[0];

  beforeAll(async () => {
    admin = new Client({ connectionString: CONNECTION });
    await admin.connect();
    await admin.query(`
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = '${RUNTIME}') then
          create role ${RUNTIME} login nosuperuser nobypassrls password '${PASSWORD}';
        end if;
      end $$`);
    await admin.query(`alter role ${RUNTIME} login nosuperuser nobypassrls password '${PASSWORD}'`);
    await admin.query(readFileSync(GRANTS, 'utf8'));
    const url = new URL(CONNECTION ?? '');
    url.username = RUNTIME;
    url.password = PASSWORD;
    runtime = new Client({ connectionString: url.toString() });
    await runtime.connect();

    gone = await setUp(org('gone'), shared);
    kept = await setUp(org('kept'), other);
    await fill(gone, lonely, `P-${stamp}-1`);
    await fill(kept, shared, `P-${stamp}-2`);
  });

  afterAll(async () => {
    await runtime?.end();
    await admin?.end();
  });

  it('keeps finished records unchangeable for the runtime, purge mark or not', async () => {
    await runtime.query('begin');
    try {
      await runtime.query("select set_config('app.tenant_id', $1, true)", [kept]);
      await expect(
        runtime.query('delete from attendance_time_event where tenant_id = $1', [kept]),
      ).rejects.toThrow();
    } finally {
      await runtime.query('rollback');
    }
    await expect(
      runtime.query(
        `insert into tenant_closure (tenant_id, created_by, updated_by, purge_txid)
         values ($1, 'x', 'x', txid_current())`,
        [kept],
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      runtime.query('select app_memberships_elsewhere($1, $2)', [kept, kept]),
    ).rejects.toThrow(/permission denied/);
    // Closing and purging belong to the deletion task, never to the internet-facing runtime.
    await expect(
      runtime.query('select * from app_close_tenant($1, $2)', [kept, ACTOR]),
    ).rejects.toThrow(/permission denied/);
    await expect(runtime.query('select * from app_purge_tenant($1)', [kept])).rejects.toThrow(
      /permission denied/,
    );
  });

  it('never closes a company an operator bound by hand, only one cloud setup made', async () => {
    const handMade = (await admin.query<{ id: string }>('select app_uuid_v7()::text as id')).rows[0]
      ?.id as string;
    await admin.query('begin');
    await admin.query("select set_config('app.tenant_id', $1, true)", [handMade]);
    await admin.query(
      `insert into tenant_platform_binding (id, tenant_id, platform_issuer, platform_tenant_id,
                                            created_at, created_by, updated_at, updated_by, version)
       values (app_uuid_v7(), $1, $2, $3, now(), 'bootstrap-tenant', now(), 'bootstrap-tenant', 1)`,
      [handMade, ISSUER, org('hand-made')],
    );
    await admin.query('commit');
    await expect(
      admin.query('select * from app_close_tenant($1, $2)', [handMade, ACTOR]),
    ).rejects.toThrow(/not_a_cloud_tenant/);
    expect(await count(handMade, 'tenant_platform_binding')).toBe(1);
  });

  it('refuses to purge a tenant that was not closed', async () => {
    expect(await purge(gone)).toEqual({ outcome: 'not-closed', rows_purged: '0' });
    expect(await count(gone, 'person')).toBe(1);
  });

  it('closes a tenant: nobody resolves to it any more, and nothing else changes', async () => {
    expect(
      (
        await runtime.query('select * from app_bound_memberships_of($1, $2, $3)', [
          shared,
          ISSUER,
          org('gone'),
        ])
      ).rowCount,
    ).toBe(1);
    const closed = await admin.query<{ closed_at: Date; purged_at: Date | null }>(
      'select closed_at, purged_at from app_close_tenant($1, $2)',
      [gone, ACTOR],
    );
    expect(closed.rows[0]?.purged_at).toBeNull();
    expect(
      (
        await runtime.query('select * from app_bound_memberships_of($1, $2, $3)', [
          shared,
          ISSUER,
          org('gone'),
        ])
      ).rowCount,
    ).toBe(0);
    expect(await count(gone, 'person')).toBe(1);
    await expect(
      admin.query('select * from app_close_tenant($1, $2)', [gone, 'operator:someone']),
    ).rejects.toThrow(/invalid/);
  });

  it('waits an hour after the closure', async () => {
    expect(await purge(gone)).toEqual({ outcome: 'too-soon', rows_purged: '0' });
  });

  it('deletes every row of the tenant, its lonely members, and nothing of anyone else', async () => {
    await admin.query('begin');
    await admin.query("select set_config('app.tenant_id', $1, true)", [gone]);
    await admin.query(
      "update tenant_closure set created_at = now() - interval '2 hours' where tenant_id = $1",
      [gone],
    );
    await admin.query('commit');

    const purged = await purge(gone);
    expect(purged?.outcome).toBe('purged');
    expect(Number(purged?.rows_purged)).toBeGreaterThanOrEqual(6);

    for (const table of [
      'person',
      'employment',
      'attendance_time_event',
      'tenant_membership',
      'tenant_platform_binding',
    ]) {
      expect(await count(gone, table)).toBe(0);
    }
    expect(await users(lonely)).toBe(0);
    const lonelyRows = await admin.query(
      'select 1 from workforce_user where platform_user_id = $1',
      [lonely],
    );
    // Read as the migration role under forced row-level security this may show nothing either way;
    // the resolver above is the authority. Where the reader is a superuser, the row must be gone.
    expect(lonelyRows.rowCount).toBe(0);

    // The person who also works for the other company keeps their account and that company.
    expect(await users(shared)).toBe(1);
    for (const table of ['person', 'employment', 'attendance_time_event']) {
      expect(await count(kept, table)).toBe(1);
    }
    // Its owner, and the person who also worked for the deleted company.
    expect(await count(kept, 'tenant_membership')).toBe(2);
  });

  it('answers a repeated purge with the first result', async () => {
    const again = await purge(gone);
    expect(again?.outcome).toBe('purged');
    expect(Number(again?.rows_purged)).toBeGreaterThanOrEqual(6);
  });
});
