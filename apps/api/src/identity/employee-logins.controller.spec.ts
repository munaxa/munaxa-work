import 'reflect-metadata';

import type { Server } from 'node:http';

import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { loadEnvironment } from '@work/config';
import { Dispatcher, err, runInContext, success, uuidV7, type Query } from '@work/kernel';
import { IdentityDispatcher, identityModule, inMemoryIdentityStores } from '@work/identity';
import { InMemoryUnitOfWork } from '@work/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { configureApplication } from '../application.setup.js';
import { SlidingWindowRateLimiter } from '../security/rate-limiter.js';
import { AuthenticatedTenantGuard } from '../tenancy/authenticated-tenant.guard.js';

import { EmployeeLoginsController } from './employee-logins.controller.js';
import { EmployeeLoginsService } from './employee-logins.service.js';
import { IdentityAccountsClient } from './identity-accounts.client.js';
import { MemberAdmissionController } from './member-admission.controller.js';
import { grantsForSession } from './mfa-sensitive-permissions.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import { runWithGrants } from './request-grants.js';
import { WORK_ROLES_CLIENT, WORK_ROLES_LIMITER } from './work-role-calls.js';

/**
 * "Add employee login" (walkthrough C-1) and admitting a known account (M-4), through the real
 * controllers, service, pipeline, identity module and filter, against a stand-in for Identity's
 * organisation account routes that answers per path and remembers every question.
 */

const TENANT = uuidV7();
const EMPLOYMENT = uuidV7();
const OTHER_EMPLOYMENT = uuidV7();
const BASE = 'https://identity.example.test/api/auth/organisation/products/work/';
const environment = loadEnvironment({
  APP_NAME: 'munaxa-work-test',
  APP_VERSION: '0.0.0-test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/work',
});

interface Asked {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

type Route = (asked: Asked) => Answer | undefined;

/** Identity, answering by the first route that knows the question; 404 otherwise. */
const identityRouting = (routes: Route[], asked: Asked[]): typeof fetch =>
  ((input: URL, init: RequestInit) => {
    const question: Asked = {
      method: init.method ?? 'GET',
      path: input.toString().slice(BASE.length),
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    };
    asked.push(question);
    const answer = routes.map((route) => route(question)).find((found) => found !== undefined);
    return Promise.resolve(
      Response.json(answer?.body ?? { code: 'NOT_FOUND' }, { status: answer?.status ?? 404 }),
    );
  }) as typeof fetch;

/** The directory, as Identity keeps it for the administrator's organisation. */
const directoryOf =
  (accounts: Record<string, Record<string, unknown>>): Route =>
  (asked) => {
    if (asked.method !== 'GET' || !asked.path.startsWith('accounts?ids=')) return undefined;
    const ids = decodeURIComponent(asked.path.slice('accounts?ids='.length)).split(',');
    return {
      status: 200,
      body: { accounts: ids.flatMap((id) => (accounts[id] === undefined ? [] : [accounts[id]])) },
    };
  };

const login = (accountId: string, email: string, pending = true): Record<string, unknown> => ({
  accountId,
  email,
  displayName: 'Omar Haddad',
  status: 'active',
  emailVerified: !pending,
  invitationPending: pending,
});

interface Stage {
  readonly server: Server;
  readonly asked: Asked[];
}

const stage = async (
  routes: Route[],
  session: { grants: readonly string[]; mfa: boolean },
): Promise<Stage> => {
  const stores = inMemoryIdentityStores();
  const dispatcher = new Dispatcher(new PlatformPermissionChecker());
  const module = identityModule({
    unitOfWork: new InMemoryUnitOfWork(TENANT),
    stores,
    settings: {
      settingsFor: () =>
        Promise.resolve({
          language: 'ar',
          calendar: 'gregorian' as const,
          timeZone: 'Asia/Amman',
          numerals: 'western' as const,
          invitationValidityDays: 14,
          defaultPortals: ['employee' as const],
        }),
    },
    clock: { now: () => new Date('2026-11-30T10:00:00Z') },
  });
  for (const handler of module.commands ?? []) dispatcher.registerCommand(handler);
  for (const handler of module.queries ?? []) dispatcher.registerQuery(handler);
  // The employment module's read, standing in: two employments exist in this tenant.
  dispatcher.registerQuery({
    queryName: 'employment.read-employment',
    permission: 'employment.employment.read',
    handle: (query: Query & { employmentId?: string }) =>
      Promise.resolve(
        query.employmentId === EMPLOYMENT || query.employmentId === OTHER_EMPLOYMENT
          ? success({ employmentId: query.employmentId })
          : err({ kind: 'not_found' as const, resource: 'employment' }),
      ),
  });

  const asked: Asked[] = [];
  const testing = await Test.createTestingModule({
    controllers: [EmployeeLoginsController, MemberAdmissionController],
    providers: [
      EmployeeLoginsService,
      { provide: IdentityDispatcher, useValue: new IdentityDispatcher(dispatcher) },
      {
        provide: WORK_ROLES_CLIENT,
        useValue: new IdentityAccountsClient(
          BASE,
          1_000,
          identityRouting(routes, asked),
          'w'.repeat(40),
        ),
      },
      {
        provide: WORK_ROLES_LIMITER,
        useValue: { store: new SlidingWindowRateLimiter(), now: () => 1_000_000 },
      },
      { provide: APP_GUARD, useClass: AuthenticatedTenantGuard },
    ],
  }).compile();
  const application = testing.createNestApplication();
  application.use(
    (incoming: { mfaWithheld?: ReadonlySet<string> }, _: unknown, next: () => void) => {
      const { usable, withheld } = grantsForSession(session.grants, {
        requirement: 'required',
        mfaSatisfied: session.mfa,
      });
      const remembering = incoming;
      remembering.mfaWithheld = withheld;
      runInContext({ tenantId: TENANT, correlationId: uuidV7(), actor: 'user:lina' }, () =>
        runWithGrants(usable, next, withheld),
      );
    },
  );
  configureApplication(application, environment);
  await application.init();
  open.push(application);
  return { server: application.getHttpServer() as Server, asked };
};

let open: INestApplication[] = [];
afterEach(async () => {
  await Promise.all(open.map((application) => application.close()));
  open = [];
});

const ADMIN = {
  grants: [
    'identity.membership.manage',
    'identity.membership.read',
    'identity.employment-link.read',
    'employment.employment.read',
  ],
  mfa: true,
};
const TOKEN = { authorization: 'Bearer linas-own-token' };
const OMAR = { employmentId: EMPLOYMENT, email: 'omar@nour.example', locale: 'ar' };

const invited: Route = (asked) =>
  asked.method === 'POST' && asked.path === 'accounts'
    ? {
        status: 201,
        body: { accountId: 'acct-omar', result: 'invited', emailVerified: false, created: true },
      }
    : undefined;

const codeOf = (response: request.Response): [number, string | undefined] => [
  response.status,
  (response.body as { code?: string }).code,
];

describe('adding an employee login', () => {
  it('invites the person at Identity, then admits, links and opens the employee portal', async () => {
    const staged = await stage(
      [invited, directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) })],
      ADMIN,
    );

    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send({ ...OMAR, displayName: 'Omar Haddad' });

    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({
      accountId: 'acct-omar',
      employmentId: EMPLOYMENT,
      login: 'invited',
      emailVerified: false,
      role: 'work-employee',
      created: true,
    });
    expect(staged.asked[0]).toEqual({
      method: 'POST',
      path: 'accounts',
      body: {
        email: 'omar@nour.example',
        role: 'work-employee',
        displayName: 'Omar Haddad',
        locale: 'ar',
      },
    });

    const { membershipId } = added.body as { membershipId: string };
    const listed = await request(staged.server)
      .get(`/api/v1/identity/member-sign-ins?membershipIds=${membershipId}`)
      .set(TOKEN);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual({
      members: [
        {
          membershipId,
          membershipStatus: 'active',
          email: 'omar@nour.example',
          displayName: 'Omar Haddad',
          emailVerified: false,
          invitationPending: true,
          accountStatus: 'active',
        },
      ],
    });
  });

  it('answers a retry with what the first request made, and asks Identity to add nothing', async () => {
    const staged = await stage(
      [invited, directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) })],
      ADMIN,
    );
    const first = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);
    const again = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send({ ...OMAR, email: 'OMAR@Nour.example' });

    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({
      membershipId: (first.body as { membershipId: string }).membershipId,
      login: 'already-invited',
      created: false,
    });
    expect(staged.asked.filter((asked) => asked.path === 'accounts')).toHaveLength(1);
  });

  it('refuses a second, different login for the same employment before Identity adds one', async () => {
    const staged = await stage(
      [invited, directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) })],
      ADMIN,
    );
    await request(staged.server).post('/api/v1/identity/employee-logins').set(TOKEN).send(OMAR);
    const other = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send({ ...OMAR, email: 'someone.else@nour.example' });

    expect(codeOf(other)).toEqual([409, 'work.employment_has_login']);
    expect(staged.asked.filter((asked) => asked.path === 'accounts')).toHaveLength(1);
  });

  it('refuses an employment that does not exist here, and never asks Identity', async () => {
    const staged = await stage([invited], ADMIN);
    const response = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send({ ...OMAR, employmentId: uuidV7() });

    expect(codeOf(response)).toEqual([404, 'work.employment_not_found']);
    expect(staged.asked).toEqual([]);
  });

  it("passes on Identity's neutral refusal of an address it will not use", async () => {
    const staged = await stage(
      [
        (asked) =>
          asked.path === 'accounts'
            ? { status: 409, body: { code: 'ACCOUNT_UNAVAILABLE' } }
            : undefined,
      ],
      ADMIN,
    );
    const response = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send({ ...OMAR, email: 'taken@elsewhere.example' });

    expect(codeOf(response)).toEqual([409, 'work.login_unavailable']);
    // Nothing was admitted: the next try for the same employment starts from scratch.
    const listed = await request(staged.server)
      .get(`/api/v1/identity/member-sign-ins?membershipIds=${uuidV7()}`)
      .set(TOKEN);
    expect(listed.body).toEqual({ members: [] });
  });

  it('is refused work.mfa_required without a second factor, before Identity is asked', async () => {
    const staged = await stage([invited], { ...ADMIN, mfa: false });
    const response = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);

    expect(codeOf(response)).toEqual([403, 'work.mfa_required']);
    expect(staged.asked).toEqual([]);
  });

  it('rejects a malformed address or a control character in the name as a bad request', async () => {
    const staged = await stage([invited], ADMIN);
    const badEmail = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send({ ...OMAR, email: 'not-an-address' });
    const badName = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send({ ...OMAR, displayName: 'Omar\r\nX-Injected: 1' });

    expect([badEmail.status, badName.status]).toEqual([400, 400]);
    expect(staged.asked).toEqual([]);
  });
});

describe('resending and withdrawing the invitation', () => {
  it("asks Identity about the member's own account, and an unknown membership is not found", async () => {
    const staged = await stage(
      [
        invited,
        directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }),
        (asked) =>
          asked.path === 'accounts/acct-omar/invitation' && asked.method === 'POST'
            ? { status: 200, body: { accountId: 'acct-omar', result: 'reinvited' } }
            : undefined,
        (asked) =>
          asked.path === 'accounts/acct-omar/invitation' && asked.method === 'DELETE'
            ? {
                status: 200,
                body: { accountId: 'acct-omar', revoked: true, rolesRemoved: ['work-employee'] },
              }
            : undefined,
      ],
      ADMIN,
    );
    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);
    const { membershipId } = added.body as { membershipId: string };
    const path = `/api/v1/identity/members/${membershipId}/login-invitation`;

    const resent = await request(staged.server).post(path).set(TOKEN);
    expect([resent.status, resent.body]).toEqual([200, { membershipId, invitation: 'sent' }]);

    const withdrawn = await request(staged.server).delete(path).set(TOKEN);
    expect([withdrawn.status, withdrawn.body]).toEqual([
      200,
      { membershipId, invitation: 'withdrawn', rolesRemoved: ['work-employee'] },
    ]);

    const unknown = await request(staged.server)
      .post(`/api/v1/identity/members/${uuidV7()}/login-invitation`)
      .set(TOKEN);
    expect(unknown.status).toBe(404);
  });

  it("maps Identity's 'invited a moment ago' to its own code", async () => {
    const staged = await stage(
      [
        invited,
        directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }),
        (asked) =>
          asked.path.endsWith('/invitation')
            ? { status: 429, body: { code: 'INVITED_RECENTLY' } }
            : undefined,
      ],
      ADMIN,
    );
    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);
    const { membershipId } = added.body as { membershipId: string };
    const resent = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/login-invitation`)
      .set(TOKEN);

    expect(codeOf(resent)).toEqual([429, 'work.invited_recently']);
  });
});

describe('admitting a known account (M-4)', () => {
  it('admits an active account Identity knows in this organisation', async () => {
    const staged = await stage(
      [directoryOf({ 'acct-rana': login('acct-rana', 'rana@nour.example', false) })],
      ADMIN,
    );
    const response = await request(staged.server)
      .post('/api/v1/identity/members')
      .set(TOKEN)
      .send({ platformUserId: 'acct-rana' });

    expect(response.status).toBe(201);
    expect(staged.asked.map((asked) => asked.path)).toEqual(['accounts?ids=acct-rana']);
  });

  it('answers the same neutral 422 for unknown, foreign, disabled and malformed identifiers', async () => {
    const staged = await stage(
      [
        directoryOf({
          'acct-gone': { ...login('acct-gone', 'gone@nour.example', false), status: 'disabled' },
        }),
      ],
      ADMIN,
    );
    const answers = await Promise.all(
      ['acct-in-another-org', 'acct-gone', 'bad id/../x'].map(async (platformUserId) =>
        codeOf(
          await request(staged.server)
            .post('/api/v1/identity/members')
            .set(TOKEN)
            .send({ platformUserId }),
        ),
      ),
    );

    expect(answers).toEqual([
      [422, 'work.platform_account_unknown'],
      [422, 'work.platform_account_unknown'],
      [422, 'work.platform_account_unknown'],
    ]);
    expect(staged.asked).toHaveLength(2);
  });
});
