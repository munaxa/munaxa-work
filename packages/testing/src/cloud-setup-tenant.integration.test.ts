import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * `app_set_up_cloud_tenant` (Munaxa Control's "New customer" for Work in the cloud, 17 Dec 2026),
 * called exactly as the deployment calls it: as the runtime role `work_app`, with the deployed
 * grant file applied verbatim. It proves that the one way the runtime role can make a binding only
 * ever adds a NEW tenant for an organisation nobody is bound to yet, admits the owner as its first
 * member so the request path resolves them (ADR-0080), answers a retry with the same tenant, and
 * changes nothing for an organisation that is already bound or a person Work already knows.
 */

const CONNECTION = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const RUNTIME = 'work_app';
/**
 * Stands for the deployment's owner role, which owns the function there: an ordinary role, subject
 * to the forced row-level security. CI migrates as a superuser, which no policy constrains, so the
 * function is handed to this role for the suite and handed back after it.
 */
const OWNER = 'work_cloud_setup_owner_test';
const SIGNATURE = 'app_set_up_cloud_tenant(varchar, varchar, varchar, varchar)';
const PASSWORD = 'probe';
const ISSUER = 'https://identity.cloud-setup-test.invalid';
const GRANTS = fileURLToPath(new URL('../../../deploy/aws/runtime-grants.sql', import.meta.url));

const stamp = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
const person = (suffix: string): string => `cloud-setup-${stamp}-${suffix}`;
const org = (suffix: string): string => `org-cloud-${stamp}-${suffix}`;
const ACTOR = `cloud-setup:${stamp}`;

if (CONNECTION === undefined && process.env.CI !== undefined) {
  throw new Error('Cloud setup tests require a database. Set TEST_DATABASE_URL.');
}

const describeWithDatabase = CONNECTION === undefined ? describe.skip : describe;

describeWithDatabase('a new Work company for a cloud customer (app_set_up_cloud_tenant)', () => {
  let admin: Client;
  let runtime: Client;
  const tenants: string[] = [];
  let previousOwner: string | undefined;

  const setUp = async (organisation: string, owner: string, actor = ACTOR) => {
    const row = (
      await runtime.query<{ tenant_id: string | null; outcome: string }>(
        'select tenant_id, outcome from app_set_up_cloud_tenant($1, $2, $3, $4)',
        [ISSUER, organisation, owner, actor],
      )
    ).rows[0];
    if (row?.tenant_id) tenants.push(row.tenant_id);
    return row;
  };

  const resolve = async (owner: string, organisation: string): Promise<string[]> =>
    (
      await runtime.query<{ tenant_id: string }>(
        'select tenant_id from app_bound_memberships_of($1, $2, $3)',
        [owner, ISSUER, organisation],
      )
    ).rows.map((row) => row.tenant_id);

  const bindings = async (organisation: string): Promise<number> =>
    Number(
      (
        await admin.query<{ n: string }>(
          'select count(*) as n from tenant_platform_binding where platform_tenant_id = $1',
          [organisation],
        )
      ).rows[0]?.n ?? 0,
    );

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
    await admin.query(`
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = '${OWNER}') then
          create role ${OWNER} nologin nosuperuser nobypassrls;
        end if;
      end $$`);
    await admin.query(`grant usage, create on schema public to ${OWNER}`);
    await admin.query(
      `grant select, insert on workforce_user, tenant_membership, tenant_platform_binding to ${OWNER}`,
    );
    await admin.query(`grant execute on all functions in schema public to ${OWNER}`);
    previousOwner = (
      await admin.query<{ owner: string }>(
        `select r.rolname as owner from pg_proc p join pg_roles r on r.oid = p.proowner
          where p.proname = 'app_set_up_cloud_tenant'`,
      )
    ).rows[0]?.owner;
    await admin.query(`alter function ${SIGNATURE} owner to ${OWNER}`);
    const url = new URL(CONNECTION ?? '');
    url.username = RUNTIME;
    url.password = PASSWORD;
    runtime = new Client({ connectionString: url.toString() });
    await runtime.connect();
  });

  afterAll(async () => {
    await runtime?.end();
    if (previousOwner !== undefined) {
      await admin?.query(`alter function ${SIGNATURE} owner to ${previousOwner}`);
    }
    await admin?.query(`revoke create on schema public from ${OWNER}`);
    if (tenants.length > 0) {
      await admin?.query('delete from tenant_membership where tenant_id = any($1::uuid[])', [
        tenants,
      ]);
      await admin?.query('delete from tenant_platform_binding where tenant_id = any($1::uuid[])', [
        tenants,
      ]);
    }
    await admin?.query('delete from workforce_user where platform_user_id like $1', [
      `cloud-setup-${stamp}-%`,
    ]);
    await admin?.end();
  });

  it('makes a new tenant bound to the organisation, with the owner as its first member', async () => {
    const organisation = org('nour');
    const owner = person('lina');
    const made = await setUp(organisation, owner);
    expect(made?.outcome).toBe('created');
    expect(made?.tenant_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await resolve(owner, organisation)).toEqual([made?.tenant_id]);
    const binding = (
      await admin.query<{ created_by: string }>(
        'select created_by from tenant_platform_binding where tenant_id = $1',
        [made?.tenant_id],
      )
    ).rows[0];
    expect(binding?.created_by).toBe(ACTOR);
  });

  it('answers a retry with the same tenant and writes nothing more', async () => {
    const organisation = org('retry');
    const owner = person('retry');
    const first = await setUp(organisation, owner);
    const second = await setUp(organisation, owner);
    expect(second).toEqual({ tenant_id: first?.tenant_id, outcome: 'exists' });
    expect(await bindings(organisation)).toBe(1);
  });

  it('never admits another person to an organisation already bound', async () => {
    const organisation = org('taken');
    const first = await setUp(organisation, person('first'));
    const intruder = person('intruder');
    const second = await setUp(organisation, intruder);
    expect(second).toEqual({ tenant_id: first?.tenant_id, outcome: 'taken' });
    expect(await resolve(intruder, organisation)).toEqual([]);
  });

  it('gives a person Work already knows the new company on the same workforce user (review M-2)', async () => {
    const owner = person('known');
    const first = await setUp(org('known-1'), owner);
    const organisation = org('known-2');
    const second = await setUp(organisation, owner);
    expect(second?.outcome).toBe('created');
    expect(second?.tenant_id).not.toBe(first?.tenant_id);
    expect(await resolve(owner, organisation)).toEqual([second?.tenant_id]);
    const users = await admin.query<{ n: string }>(
      'select count(*)::text as n from workforce_user where platform_user_id = $1',
      [owner],
    );
    expect(users.rows[0]?.n).toBe('1');
  });

  it('refuses an issuer that is not an https URL (review L-1)', async () => {
    const row = (
      await runtime.query<{ outcome: string }>(
        'select outcome from app_set_up_cloud_tenant($1, $2, $3, $4)',
        ['http://identity.invalid', org('plain-http'), person('plain'), ACTOR],
      )
    ).rows[0];
    expect(row?.outcome).toBe('invalid');
    expect(await bindings(org('plain-http'))).toBe(0);
  });

  it('refuses empty values and an actor that is not cloud setup', async () => {
    expect((await setUp(org('bad-1'), person('bad'), 'operator:x'))?.outcome).toBe('invalid');
    expect((await setUp('', person('bad-2')))?.outcome).toBe('invalid');
    expect((await setUp(org('bad-3'), ''))?.outcome).toBe('invalid');
    expect(await bindings(org('bad-1'))).toBe(0);
  });

  it('still leaves the runtime role no other way to write a binding', async () => {
    await expect(
      runtime.query(
        `insert into tenant_platform_binding
           (tenant_id, platform_issuer, platform_tenant_id,
            created_at, created_by, updated_at, updated_by, version)
         values (app_uuid_v7(), $1, $2, now(), 'test', now(), 'test', 1)`,
        [ISSUER, org('direct')],
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
