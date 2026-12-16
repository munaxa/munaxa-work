import 'reflect-metadata';

import type { Server } from 'node:http';

import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import type request from 'supertest';
import { loadEnvironment } from '@work/config';
import { Dispatcher, err, runInContext, success, uuidV7, type Query } from '@work/kernel';
import { IdentityDispatcher, identityModule, inMemoryIdentityStores } from '@work/identity';
import { InMemoryUnitOfWork } from '@work/testing';

import { configureApplication } from '../application.setup.js';
import { SlidingWindowRateLimiter } from '../security/rate-limiter.js';
import { AuthenticatedTenantGuard } from '../tenancy/authenticated-tenant.guard.js';

import { ColleagueInvitationsController } from './colleague-invitations.controller.js';
import { EmployeeLoginBlockController, EmployeeLoginBlockService } from './employee-login-block.js';
import { SignInRuleController, SignInRuleService } from './sign-in-rule.js';
import { EmployeeLoginsController } from './employee-logins.controller.js';
import { EmployeeNumberLoginsController } from './employee-number-logins.controller.js';
import { EmployeeNumberLoginsService } from './employee-logins.numbers.js';
import { EmployeeLoginsService } from './employee-logins.service.js';
import { IdentityAccountsClient } from './identity-accounts.client.js';
import { MemberAdmissionController } from './member-admission.controller.js';
import { MemberRemovalController, MemberRemovalService } from './member-removal.controller.js';
import { grantsForSession } from './mfa-sensitive-permissions.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import { runWithGrants } from './request-grants.js';
import { WORK_ROLES_CLIENT, WORK_ROLES_LIMITER } from './work-role-calls.js';

/**
 * The stage for "Add employee login" (walkthrough C-1) and admitting a known account (M-4): the
 * real controllers, service, pipeline, identity module and filter, against a stand-in for
 * Identity's organisation account routes that answers per path and remembers every question.
 */

export const TENANT = uuidV7();
export const EMPLOYMENT = uuidV7();
export const OTHER_EMPLOYMENT = uuidV7();
const OMAR_PERSON = uuidV7();
const OTHER_PERSON = uuidV7();
export const BASE = 'https://identity.example.test/api/auth/organisation/products/work/';
const environment = loadEnvironment({
  APP_NAME: 'munaxa-work-test',
  APP_VERSION: '0.0.0-test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/work',
});

export interface Asked {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

export interface Answer {
  readonly status: number;
  readonly body: unknown;
}

export type Route = (asked: Asked) => Answer | undefined;

/** Identity, answering by the first route that knows the question; 404 otherwise. */
export const identityRouting = (routes: Route[], asked: Asked[]): typeof fetch =>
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
export const directoryOf =
  (accounts: Record<string, Record<string, unknown>>): Route =>
  (asked) => {
    if (asked.method !== 'GET' || !asked.path.startsWith('accounts?ids=')) return undefined;
    const ids = decodeURIComponent(asked.path.slice('accounts?ids='.length)).split(',');
    return {
      status: 200,
      body: { accounts: ids.flatMap((id) => (accounts[id] === undefined ? [] : [accounts[id]])) },
    };
  };

export const login = (
  accountId: string,
  email: string,
  pending = true,
): Record<string, unknown> => ({
  accountId,
  email,
  displayName: 'Omar Haddad',
  status: 'active',
  emailVerified: !pending,
  invitationPending: pending,
});

export interface Stage {
  readonly server: Server;
  readonly asked: Asked[];
}

/** The identity module in memory, plus the employment module's read: two employments exist. */
const dispatcherWithEmployments = (): Dispatcher => {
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
  dispatcher.registerQuery({
    queryName: 'employment.read-employment',
    permission: 'employment.employment.read',
    handle: (query: Query & { employmentId?: string }) =>
      Promise.resolve(
        query.employmentId === EMPLOYMENT || query.employmentId === OTHER_EMPLOYMENT
          ? success({
              employmentId: query.employmentId,
              employment: {
                employmentId: query.employmentId,
                employmentNumber:
                  query.employmentId === EMPLOYMENT ? 'EMP-2026-000001' : 'EMP-2026-000002',
                personId: query.employmentId === EMPLOYMENT ? OMAR_PERSON : OTHER_PERSON,
              },
            })
          : err({ kind: 'not_found' as const, resource: 'employment' }),
      ),
  });
  // Omar's HR record holds his address (review of F5, H-1); the other person's holds none.
  dispatcher.registerQuery({
    queryName: 'people.read-profile',
    permission: 'people.person.read',
    handle: (query: Query & { personId?: string }) =>
      Promise.resolve(
        success({
          contacts:
            query.personId === OMAR_PERSON
              ? [{ channel: 'email', purpose: 'personal', value: 'Omar@Nour.example' }]
              : [],
        }),
      ),
  });
  return dispatcher;
};

export interface Session {
  readonly grants: readonly string[];
  readonly mfa: boolean;
  /** The administrator as Identity vouched for them, as the tenancy middleware attaches it. */
  readonly principal?: { readonly platformUserId: string; readonly email?: string };
}

export const stage = async (routes: Route[], session: Session): Promise<Stage> => {
  const dispatcher = dispatcherWithEmployments();
  const asked: Asked[] = [];
  const testing = await Test.createTestingModule({
    controllers: [
      ColleagueInvitationsController,
      EmployeeLoginsController,
      EmployeeNumberLoginsController,
      MemberAdmissionController,
      MemberRemovalController,
      EmployeeLoginBlockController,
      SignInRuleController,
    ],
    providers: [
      EmployeeLoginsService,
      EmployeeLoginBlockService,
      MemberRemovalService,
      SignInRuleService,
      EmployeeNumberLoginsService,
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
    (
      incoming: { mfaWithheld?: ReadonlySet<string>; principal?: unknown },
      _: unknown,
      next: () => void,
    ) => {
      const { usable, withheld } = grantsForSession(session.grants, {
        requirement: 'required',
        mfaSatisfied: session.mfa,
      });
      const remembering = incoming;
      remembering.mfaWithheld = withheld;
      if (session.principal !== undefined) remembering.principal = session.principal;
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
/** Closes every application `stage` opened; each spec calls it after each test. */
export const closeStaged = async (): Promise<void> => {
  await Promise.all(open.map((application) => application.close()));
  open = [];
};

export const ADMIN = {
  grants: [
    'identity.employee-login.manage',
    'identity.membership.manage',
    'identity.membership.read',
    'identity.employment-link.read',
    'employment.employment.read',
  ],
  mfa: true,
};
export const TOKEN = { authorization: 'Bearer linas-own-token' };
export const OMAR = { employmentId: EMPLOYMENT, email: 'omar@nour.example', locale: 'ar' };

export const invited: Route = (asked) =>
  asked.method === 'POST' && asked.path === 'accounts'
    ? {
        status: 201,
        body: { accountId: 'acct-omar', result: 'invited', emailVerified: false, created: true },
      }
    : undefined;

export const codeOf = (response: request.Response): [number, string | undefined] => [
  response.status,
  (response.body as { code?: string }).code,
];

/** Identity answering an add with an account somebody already uses (`exists`). */
export const existing =
  (accountId: string, roleChanged: boolean): Route =>
  (asked) =>
    asked.method === 'POST' && asked.path === 'accounts'
      ? {
          status: 200,
          body: {
            accountId,
            result: 'exists',
            emailVerified: true,
            created: false,
            role: { key: 'work-employee', changed: roleChanged },
          },
        }
      : undefined;

/** Identity taking a role back, or withdrawing an invitation: whatever Work asks, it confirms. */
export const undone: Route = (asked) => {
  if (asked.method === 'DELETE' && asked.path.endsWith('/roles/work-employee')) {
    return { status: 200, body: { accountId: 'x', role: 'work-employee', changed: true } };
  }
  if (asked.method === 'DELETE' && asked.path.endsWith('/invitation')) {
    const accountId = decodeURIComponent(asked.path.split('/')[1] ?? '');
    return { status: 200, body: { accountId, revoked: true, rolesRemoved: ['work-employee'] } };
  }
  return undefined;
};
