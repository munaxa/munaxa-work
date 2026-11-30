import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Work security review 02, S2-3: the resolution functions cannot be steered by a temporary table,
 * and the two bound ones are not PUBLIC.
 *
 * The review showed, as the runtime role, that `create temp table tenant_platform_binding` made
 * `app_bound_tenant_of` answer a tenant of the caller's choosing, because `set search_path =
 * public` searches an implicit `pg_temp` first. Migration 20261130140000 names `pg_temp` last and
 * qualifies every table; this repeats the attack and expects nothing.
 */

const CONNECTION = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const PROBE = 'work_resolver_probe_test';
const STRANGER = 'work_resolver_stranger_test';
const PASSWORD = 'probe';
const ISSUER = 'https://issuer.resolver-test.invalid';
const SHADOW_TENANT = '11111111-1111-4111-8111-111111111111';

if (CONNECTION === undefined && process.env.CI !== undefined) {
  throw new Error('Resolver hardening tests require a database. Set TEST_DATABASE_URL.');
}

const describeWithDatabase = CONNECTION === undefined ? describe.skip : describe;

const urlFor = (role: string): string => {
  const url = new URL(CONNECTION ?? '');
  url.username = role;
  url.password = PASSWORD;
  return url.toString();
};

describeWithDatabase('resolver functions (review 02, S2-3)', () => {
  let admin: Client;
  let probe: Client;
  let stranger: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: CONNECTION });
    await admin.connect();
    for (const role of [PROBE, STRANGER]) {
      await admin.query(`
        do $$ begin
          if not exists (select 1 from pg_roles where rolname = '${role}') then
            create role ${role} login nosuperuser nobypassrls password '${PASSWORD}';
          end if;
        end $$`);
      await admin.query(`grant usage on schema public to ${role}`);
    }
    // The probe holds what the runtime role holds on the two functions, and TEMP (PUBLIC's default).
    await admin.query(
      `grant execute on function app_bound_tenant_of(varchar, varchar) to ${PROBE}`,
    );
    await admin.query(
      `grant execute on function app_bound_memberships_of(varchar, varchar, varchar) to ${PROBE}`,
    );
    probe = new Client({ connectionString: urlFor(PROBE) });
    stranger = new Client({ connectionString: urlFor(STRANGER) });
    await probe.connect();
    await stranger.connect();
  });

  afterAll(async () => {
    await probe?.end();
    await stranger?.end();
    for (const role of [PROBE, STRANGER]) {
      await admin?.query(
        `revoke all on function app_bound_tenant_of(varchar, varchar) from ${role}`,
      );
      await admin?.query(
        `revoke all on function app_bound_memberships_of(varchar, varchar, varchar) from ${role}`,
      );
    }
    await admin?.end();
  });

  it('is not answered by a temporary table of the same name', async () => {
    const organisation = `org-shadow-${Date.now().toString(36)}`;
    const ask = async () =>
      (
        await probe.query<{ tenant_id: string | null }>(
          'select app_bound_tenant_of($1::varchar, $2::varchar) as tenant_id',
          [ISSUER, organisation],
        )
      ).rows[0]?.tenant_id;
    expect(await ask()).toBeNull();

    await probe.query(`create temp table tenant_platform_binding (
        tenant_id uuid, platform_issuer varchar, platform_tenant_id varchar, deleted_at timestamptz)`);
    await probe.query('insert into tenant_platform_binding values ($1, $2, $3, null)', [
      SHADOW_TENANT,
      ISSUER,
      organisation,
    ]);
    expect(await ask()).toBeNull();
    const memberships = await probe.query(
      'select tenant_id from app_bound_memberships_of($1, $2, $3)',
      ['anyone', ISSUER, organisation],
    );
    expect(memberships.rows).toEqual([]);
    await probe.query('drop table pg_temp.tenant_platform_binding');
  });

  it('names pg_temp last, stays owned by the resolver, and is not PUBLIC', async () => {
    const functions = await admin.query<{
      proname: string;
      proconfig: string[];
      owner: string;
      public_execute: boolean;
    }>(
      `select p.proname, p.proconfig, r.rolname as owner,
              has_function_privilege('public', p.oid, 'execute') as public_execute
         from pg_proc p join pg_roles r on r.oid = p.proowner
        where p.proname in ('app_memberships_of', 'app_bound_memberships_of', 'app_bound_tenant_of')
        order by p.proname`,
    );
    expect(functions.rows).toEqual([
      {
        proname: 'app_bound_memberships_of',
        proconfig: ['search_path=pg_catalog, public, pg_temp'],
        owner: 'work_membership_resolver',
        public_execute: false,
      },
      {
        proname: 'app_bound_tenant_of',
        proconfig: ['search_path=pg_catalog, public, pg_temp'],
        owner: 'work_membership_resolver',
        public_execute: false,
      },
      {
        proname: 'app_memberships_of',
        proconfig: ['search_path=pg_catalog, public, pg_temp'],
        owner: 'work_membership_resolver',
        public_execute: true,
      },
    ]);
    await expect(
      stranger.query('select app_bound_tenant_of($1::varchar, $2::varchar)', [ISSUER, 'x']),
    ).rejects.toThrowError(/permission denied/);
    await expect(
      stranger.query('select * from app_bound_memberships_of($1, $2, $3)', ['a', ISSUER, 'x']),
    ).rejects.toThrowError(/permission denied/);
  });
});
