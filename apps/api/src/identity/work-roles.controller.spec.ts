import 'reflect-metadata';

import type { Server } from 'node:http';

import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { loadEnvironment } from '@work/config';
import { Dispatcher, runInContext, uuidV7 } from '@work/kernel';
import { IdentityDispatcher, identityModule, inMemoryIdentityStores } from '@work/identity';
import { InMemoryUnitOfWork } from '@work/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { configureApplication } from '../application.setup.js';
import { AuthenticatedTenantGuard } from '../tenancy/authenticated-tenant.guard.js';

import { grantsForSession } from './mfa-sensitive-permissions.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import { runWithGrants } from './request-grants.js';
import { IdentityWorkRolesClient, workRolesBaseFrom } from './work-roles.client.js';
import { WORK_ROLES_CLIENT, WorkRolesController } from './work-roles.controller.js';

/**
 * The company administrator's Work role routes (ADR-0081), through the real controller, pipeline,
 * filter and the real client, against a stand-in for Identity that records what it was asked.
 */

const TENANT = uuidV7();
const OTHER_TENANT = uuidV7();
const BASE = 'https://identity.example.test/api/auth/organisation/products/work/';
const environment = loadEnvironment({
  APP_NAME: 'munaxa-work-test',
  APP_VERSION: '0.0.0-test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/work',
});

interface Asked {
  readonly method: string;
  readonly url: string;
  readonly authorization: string | null;
}

/** Identity, answering `status` and `body` to everything, and remembering each question. */
const identityAnswering = (status: number, body: unknown, asked: Asked[]): typeof fetch =>
  ((input: URL, init: RequestInit) => {
    asked.push({
      method: init.method ?? 'GET',
      url: input.toString(),
      authorization: new Headers(init.headers).get('authorization'),
    });
    return Promise.resolve(Response.json(body, { status }));
  }) as typeof fetch;

interface Stage {
  readonly application: INestApplication;
  readonly membershipId: string;
  readonly neighbourId: string;
  readonly asked: Asked[];
}

const stage = async (
  answer: { status: number; body: unknown },
  session: { grants: readonly string[]; mfa: boolean },
): Promise<Stage> => {
  const stores = inMemoryIdentityStores();
  const build = (tenantId: string): Dispatcher => {
    const dispatcher = new Dispatcher(new PlatformPermissionChecker());
    const module = identityModule({
      unitOfWork: new InMemoryUnitOfWork(tenantId),
      stores,
      settings: {
        settingsFor: () =>
          Promise.resolve({
            language: 'en',
            calendar: 'gregorian' as const,
            timeZone: 'UTC',
            numerals: 'western' as const,
            invitationValidityDays: 14,
            defaultPortals: ['employee' as const],
          }),
      },
      clock: { now: () => new Date('2026-11-29T10:00:00Z') },
    });
    for (const handler of module.commands ?? []) dispatcher.registerCommand(handler);
    for (const handler of module.queries ?? []) dispatcher.registerQuery(handler);
    return dispatcher;
  };
  const admit = (tenantId: string, platformUserId: string): Promise<string> =>
    runInContext({ tenantId, correlationId: uuidV7(), actor: 'user:seed' }, () =>
      runWithGrants(new Set(['identity.membership.manage']), async () => {
        const command = { commandName: 'identity.admit-member', platformUserId };
        const admitted = await build(tenantId).send<{ membershipId: string }>(command);
        if (!admitted.ok) throw new Error('seed failed');
        return admitted.value.membershipId;
      }),
    );
  const membershipId = await admit(TENANT, 'platform-sara');
  const neighbourId = await admit(OTHER_TENANT, 'platform-jasmine');

  const asked: Asked[] = [];
  const testing = await Test.createTestingModule({
    controllers: [WorkRolesController],
    providers: [
      { provide: IdentityDispatcher, useValue: new IdentityDispatcher(build(TENANT)) },
      {
        provide: WORK_ROLES_CLIENT,
        useValue: new IdentityWorkRolesClient(
          BASE,
          1_000,
          identityAnswering(answer.status, answer.body, asked),
        ),
      },
      { provide: APP_GUARD, useClass: AuthenticatedTenantGuard },
    ],
  }).compile();
  const application = testing.createNestApplication();
  // Stands in for the tenant middleware, with its grant split (H-5).
  application.use(
    (incoming: { mfaWithheld?: ReadonlySet<string> }, _: unknown, next: () => void) => {
      const { usable, withheld } = grantsForSession(session.grants, {
        requirement: 'required',
        mfaSatisfied: session.mfa,
      });
      const remembering = incoming;
      remembering.mfaWithheld = withheld;
      runInContext({ tenantId: TENANT, correlationId: uuidV7(), actor: 'user:admin' }, () =>
        runWithGrants(usable, next, withheld),
      );
    },
  );
  configureApplication(application, environment);
  await application.init();
  open.push(application);
  return { application, membershipId, neighbourId, asked };
};

let open: INestApplication[] = [];
afterEach(async () => {
  await Promise.all(open.map((application) => application.close()));
  open = [];
});

const ADMIN = { grants: ['identity.membership.manage', 'identity.membership.read'], mfa: true };
const server = (staged: Stage): Server => staged.application.getHttpServer() as Server;
const TOKEN = { authorization: 'Bearer the-admins-own-token' };

describe('giving and taking a Work role', () => {
  it("forwards the administrator's own token, for the member's account, to Identity", async () => {
    const staged = await stage(
      { status: 200, body: { accountId: 'platform-sara', role: 'work-hr-admin', changed: true } },
      ADMIN,
    );
    const response = await request(server(staged))
      .put(`/api/v1/identity/members/${staged.membershipId}/work-roles/work-hr-admin`)
      .set(TOKEN);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      membershipId: staged.membershipId,
      role: 'work-hr-admin',
      changed: true,
    });
    expect(staged.asked).toEqual([
      {
        method: 'PUT',
        url: `${BASE}members/platform-sara/roles/work-hr-admin`,
        authorization: 'Bearer the-admins-own-token',
      },
    ]);
  });

  it("answers another tenant's member as not found, and never asks Identity", async () => {
    const staged = await stage({ status: 200, body: {} }, ADMIN);
    const response = await request(server(staged))
      .delete(`/api/v1/identity/members/${staged.neighbourId}/work-roles/work-hr-admin`)
      .set(TOKEN);

    expect(response.status).toBe(404);
    expect(staged.asked).toEqual([]);
  });

  it('refuses a key that is not a Work role before asking anybody', async () => {
    const staged = await stage({ status: 200, body: {} }, ADMIN);
    const response = await request(server(staged))
      .put(`/api/v1/identity/members/${staged.membershipId}/work-roles/control-admin`)
      .set(TOKEN);

    expect(response.status).toBe(400);
    expect(staged.asked).toEqual([]);
  });

  it('is refused work.mfa_required to an administrator whose session has no second factor', async () => {
    const staged = await stage({ status: 200, body: {} }, { ...ADMIN, mfa: false });
    for (const path of [
      '/api/v1/identity/work-roles',
      `/api/v1/identity/members/${staged.membershipId}/work-roles`,
    ]) {
      const response = await request(server(staged)).get(path).set(TOKEN);
      expect([response.status, (response.body as { code?: string }).code]).toEqual([
        403,
        'work.mfa_required',
      ]);
    }
    expect(staged.asked).toEqual([]);
  });

  it('is refused to somebody who does not administer members', async () => {
    const staged = await stage({ status: 200, body: {} }, { grants: ['leave.read'], mfa: true });
    const response = await request(server(staged)).get('/api/v1/identity/work-roles').set(TOKEN);

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ detail: 'Requires identity.membership.manage.' });
    expect(staged.asked).toEqual([]);
  });
});

describe("Identity's answers", () => {
  it.each([
    [409, 'LAST_ADMINISTRATOR', 409, 'work.last_administrator'],
    [422, 'ROLE_ASSIGNMENT_TOO_LARGE', 422, 'work.role_assignment_too_large'],
    [404, 'ROLE_NOT_FOUND', 404, 'work.role_not_found'],
    [404, 'ACCOUNT_NOT_FOUND', 404, 'work.member_not_found'],
    [409, 'ACCOUNT_DISABLED', 409, 'work.member_account_disabled'],
    [403, 'AUTH_MFA_REQUIRED', 403, 'work.mfa_required'],
    [403, 'AUTH_FORBIDDEN', 403, 'work.role_administration_forbidden'],
    [401, 'AUTH_UNAUTHENTICATED', 401, 'work.session_inactive'],
    [503, 'AUTH_UNAVAILABLE', 503, 'work.identity_unavailable'],
    [500, 'SOMETHING_NEW', 503, 'work.identity_unavailable'],
  ])('%i %s answers %i %s', async (status, code, answered, workCode) => {
    const staged = await stage({ status, body: { code } }, ADMIN);
    const response = await request(server(staged))
      .delete(`/api/v1/identity/members/${staged.membershipId}/work-roles/work-hr-admin`)
      .set(TOKEN);

    expect([response.status, (response.body as { code?: string }).code]).toEqual([
      answered,
      workCode,
    ]);
  });

  it('lists roles, and refuses an answer that is not the documented shape', async () => {
    const role = { key: 'work-employee', name: 'Employee', description: null, requiresMfa: false };
    const listed = await stage({ status: 200, body: { roles: [role] } }, ADMIN);
    const good = await request(server(listed)).get('/api/v1/identity/work-roles').set(TOKEN);
    expect([good.status, good.body]).toEqual([200, { roles: [role] }]);
    expect(listed.asked[0]?.url).toBe(`${BASE}roles`);

    const odd = await stage({ status: 200, body: { roles: [{ key: 1 }] } }, ADMIN);
    const bad = await request(server(odd)).get('/api/v1/identity/work-roles').set(TOKEN);
    expect(bad.status).toBe(503);
  });
});

describe("where Identity's routes are", () => {
  it('sits beside the introspection route, or at the issuer when there is none', () => {
    const base = { issuer: 'https://id.example.test' } as const;
    expect(
      workRolesBaseFrom({
        ...base,
        revocation: { kind: 'introspect', url: 'https://id.example.test/api/auth/introspect' },
      } as never),
    ).toBe('https://id.example.test/api/auth/organisation/products/work/');
    expect(workRolesBaseFrom({ ...base, revocation: { kind: 'disabled' } } as never)).toBe(
      'https://id.example.test/api/auth/organisation/products/work/',
    );
  });
});
