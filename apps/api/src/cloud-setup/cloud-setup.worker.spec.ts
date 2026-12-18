import type { Environment } from '@work/config';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';

import { CloudSetupWorker, type CloudSetupRequest } from './cloud-setup.worker.js';

const ISSUER = 'https://id.munaxa.test';
const CONTROL = 'https://control.munaxa.test';
const REQUEST_ID = '0192aaaa-0000-7000-8000-000000000001';
const TENANT = '0192bbbb-0000-7000-8000-000000000002';
const ORGANISATION_ID = '9b0d7f0e-1111-4222-8333-444455556666';
const ACCOUNT_ID = '0c1d2e3f-aaaa-4bbb-8ccc-dddddddddddd';

const environment = (overrides: Partial<Environment> = {}): Environment =>
  ({
    WORK_CLOUD_SETUP: 'enabled',
    LICENSING_MODE: 'CONTROL_PLANE',
    CONTROL_PLANE_URL: CONTROL,
    CONTROL_PLANE_TOKEN: 'mxc_control_token_for_tests',
    PLATFORM_AUTH_ISSUER: ISSUER,
    WORK_CLOUD_SETUP_CLIENT_ID: 'work-nonprod',
    WORK_CLOUD_SETUP_CLIENT_SECRET: 's'.repeat(40),
    ...overrides,
  }) as Environment;

const request = (overrides: Partial<CloudSetupRequest> = {}): CloudSetupRequest => ({
  id: REQUEST_ID,
  tenant: { slug: 'nour-logistics', name: 'Nour Logistics' },
  organisation: 'nour-logistics',
  administrator: { email: 'lina@nour.example', firstName: 'Lina', lastName: 'Haddad' },
  ...overrides,
});

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

type Answer = { status: number; body?: unknown } | 'unreachable';

/** A fetch that answers by path, and records what it was asked. */
const fakeFetch = (answers: Record<string, Answer | Answer[]>) => {
  const calls: Call[] = [];
  const queues = new Map(
    Object.entries(answers).map(([path, value]) => [
      path,
      Array.isArray(value) ? [...value] : [value],
    ]),
  );
  const impl = ((url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const path = new URL(url).pathname;
    const queue = queues.get(path);
    const answer = queue && queue.length > 1 ? queue.shift() : queue?.[0];
    if (answer === undefined) return Promise.reject(new Error(`unexpected ${path}`));
    if (answer === 'unreachable')
      return Promise.reject(Object.assign(new Error('x'), { name: 'TypeError' }));
    return Promise.resolve({
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      json: () => Promise.resolve(answer.body ?? {}),
    });
  }) as unknown as typeof fetch;
  return { calls, impl };
};

const fakePool = (rows: unknown[] | Error) => {
  const queries: { text: string; values: unknown[] }[] = [];
  const pool = {
    query: (text: string, values: unknown[]) => {
      queries.push({ text, values });
      return rows instanceof Error ? Promise.reject(rows) : Promise.resolve({ rows });
    },
  } as unknown as Pool;
  return { pool, queries };
};

const OWNER_OK = {
  status: 200,
  body: { organisationId: ORGANISATION_ID, accountId: ACCOUNT_ID, invitation: 'sent' },
};

const bodyOf = (call: Call | undefined): Record<string, unknown> =>
  JSON.parse(typeof call?.init.body === 'string' ? call.init.body : '{}') as Record<
    string,
    unknown
  >;

describe('a new Work company for a cloud customer', () => {
  it('asks Identity for the organisation and the owner, binds the company, reports the tenant', async () => {
    const http = fakeFetch({
      '/api/auth/oidc/organisations': { status: 201, body: { result: 'created' } },
      '/api/auth/oidc/work-owner': OWNER_OK,
    });
    const db = fakePool([{ tenant_id: TENANT, outcome: 'created' }]);
    const worker = new CloudSetupWorker(environment(), db.pool, http.impl);

    const report = await worker.carryOut(request());

    expect(report).toEqual({ outcome: 'done', tenantId: TENANT, invitation: 'invited' });
    const [organisation, owner] = http.calls;
    expect(organisation?.url).toBe(`${ISSUER}/api/auth/oidc/organisations`);
    expect(bodyOf(organisation)).toEqual({ key: 'nour-logistics', name: 'Nour Logistics' });
    expect(new Headers(organisation?.init.headers).get('authorization')).toBe(
      `Basic ${Buffer.from(`work-nonprod:${'s'.repeat(40)}`).toString('base64')}`,
    );
    expect(organisation?.init.redirect).toBe('error');
    expect(bodyOf(owner)).toEqual({
      organisation: 'nour-logistics',
      email: 'lina@nour.example',
      name: 'Lina Haddad',
    });
    expect(db.queries[0]?.values).toEqual([
      ISSUER,
      ORGANISATION_ID,
      ACCOUNT_ID,
      `cloud-setup:${REQUEST_ID}`,
    ]);
  });

  it('passes Control approval for an existing customer organisation', async () => {
    const http = fakeFetch({
      '/api/auth/oidc/organisations': { status: 200, body: { result: 'exists' } },
      '/api/auth/oidc/work-owner': OWNER_OK,
    });
    const worker = new CloudSetupWorker(
      environment(),
      fakePool([{ tenant_id: TENANT, outcome: 'exists' }]).pool,
      http.impl,
    );
    await worker.carryOut(request({ approval: 'a.b.c' }));
    expect(bodyOf(http.calls[0])).toMatchObject({ approval: 'a.b.c' });
  });

  it('reports what Identity or the database refused as a short code', async () => {
    const cases: [Record<string, Answer>, unknown[] | Error, string][] = [
      [
        { '/api/auth/oidc/organisations': { status: 409, body: { error: 'organisation_taken' } } },
        [],
        'ORGANISATION_TAKEN',
      ],
      [
        {
          '/api/auth/oidc/organisations': { status: 403, body: { error: 'organisation_reserved' } },
        },
        [],
        'ORGANISATION_RESERVED',
      ],
      [
        { '/api/auth/oidc/organisations': { status: 403, body: { error: 'approval_refused' } } },
        [],
        'APPROVAL_REFUSED',
      ],
      [
        {
          '/api/auth/oidc/organisations': { status: 201 },
          '/api/auth/oidc/work-owner': { status: 409, body: { error: 'administrator_exists' } },
        },
        [],
        'ADMINISTRATOR_EXISTS',
      ],
      [
        { '/api/auth/oidc/organisations': { status: 201 }, '/api/auth/oidc/work-owner': OWNER_OK },
        [{ tenant_id: TENANT, outcome: 'taken' }],
        'COMPANY_TAKEN',
      ],
      [
        { '/api/auth/oidc/organisations': { status: 201 }, '/api/auth/oidc/work-owner': OWNER_OK },
        new Error('person_exists'),
        'PERSON_EXISTS',
      ],
    ];
    for (const [answers, rows, reason] of cases) {
      const worker = new CloudSetupWorker(
        environment(),
        fakePool(rows).pool,
        fakeFetch(answers).impl,
      );
      expect(await worker.carryOut(request())).toEqual({ outcome: 'failed', reason });
    }
  });

  it('refuses a request it should never act on, before calling anybody', async () => {
    const http = fakeFetch({});
    const worker = new CloudSetupWorker(environment(), fakePool([]).pool, http.impl);
    for (const bad of [
      request({ organisation: 'munaxa-group' }),
      request({ organisation: 'A' }),
      request({ administrator: { email: 'not-an-address', firstName: null, lastName: null } }),
      request({ tenant: { slug: 'x', name: ' ' } }),
    ]) {
      expect(await worker.carryOut(bad)).toEqual({ outcome: 'failed', reason: 'INVALID_REQUEST' });
    }
    expect(http.calls).toHaveLength(0);
  });

  it('tries an outage again on the next pass, and reports it after a few', async () => {
    const http = fakeFetch({ '/api/auth/oidc/organisations': 'unreachable' });
    const worker = new CloudSetupWorker(environment(), fakePool([]).pool, http.impl);
    for (let pass = 1; pass < 5; pass += 1) expect(await worker.carryOut(request())).toBeNull();
    expect(await worker.carryOut(request())).toEqual({
      outcome: 'failed',
      reason: 'IDENTITY_UNAVAILABLE',
    });
  });

  it('collects from Control and reports each request with the deployment credential', async () => {
    const http = fakeFetch({
      '/api/v1/products/work/onboardings': {
        status: 200,
        body: { items: [request(), { id: 'not-a-uuid' }] },
      },
      '/api/auth/oidc/organisations': { status: 201 },
      '/api/auth/oidc/work-owner': OWNER_OK,
      [`/api/v1/products/work/onboardings/${REQUEST_ID}`]: { status: 200 },
    });
    const worker = new CloudSetupWorker(
      environment(),
      fakePool([{ tenant_id: TENANT, outcome: 'created' }]).pool,
      http.impl,
    );
    expect(await worker.tick()).toBe(1);
    const report = http.calls.at(-1);
    expect(report?.url).toBe(`${CONTROL}/api/v1/products/work/onboardings/${REQUEST_ID}`);
    expect(new Headers(report?.init.headers).get('authorization')).toBe(
      'Bearer mxc_control_token_for_tests',
    );
    expect(bodyOf(report)).toEqual({ outcome: 'done', tenantId: TENANT, invitation: 'invited' });
  });

  it('does nothing when it is not switched on', async () => {
    const http = fakeFetch({});
    const worker = new CloudSetupWorker(
      environment({ WORK_CLOUD_SETUP: 'disabled' }),
      fakePool([]).pool,
      http.impl,
    );
    expect(await worker.tick()).toBe(0);
    expect(http.calls).toHaveLength(0);
  });
});
