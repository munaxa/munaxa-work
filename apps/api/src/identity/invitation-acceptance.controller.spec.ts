import 'reflect-metadata';

import type { Server } from 'node:http';

import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { loadEnvironment } from '@work/config';
import {
  Dispatcher,
  currentContext,
  runInContext,
  uuidV7,
  type PlatformPrincipal,
  type UnitOfWork,
} from '@work/kernel';
import { IdentityDispatcher, identityModule, inMemoryIdentityStores } from '@work/identity';
import { InMemoryUnitOfWork } from '@work/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { configureApplication } from '../application.setup.js';
import { DATABASE_POOL } from '../persistence/database.module.js';
import { AuthenticatedTenantGuard } from '../tenancy/authenticated-tenant.guard.js';

import { InvitationAcceptanceController } from './invitation-acceptance.controller.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import { runWithGrants } from './request-grants.js';

/**
 * Accepting an invitation as somebody who is not a member yet (walkthrough C-1): the tenant is
 * the one bound to the token's organisation, the address is the one Identity checked, and the
 * grants are the person's own.
 */

const NOUR = uuidV7();
const OTHER = uuidV7();
const ISSUER = 'https://identity.example.test';
const environment = loadEnvironment({
  APP_NAME: 'munaxa-work-test',
  APP_VERSION: '0.0.0-test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/work',
});

/** Each call runs in the tenant of the context it is made in, as the Prisma unit of work does. */
const contextualUnitOfWork: UnitOfWork = {
  execute: (work) => {
    const context = currentContext();
    const tenantId = context !== undefined && 'tenantId' in context ? context.tenantId : '';
    return new InMemoryUnitOfWork(tenantId).execute(work);
  },
};

const principalOf = (overrides: Partial<PlatformPrincipal>): PlatformPrincipal => ({
  platformUserId: 'acct-omar',
  issuer: ISSUER,
  platformTenantId: 'org-nour',
  sessionId: 'sess-omar',
  authenticatedAt: new Date('2026-11-30T09:59:00Z'),
  permissions: ['identity.invitation.accept'],
  email: 'omar@nour.example',
  ...overrides,
});

interface Stage {
  readonly server: Server;
  readonly invitations: { readonly nour: string; readonly other: string };
  readonly asked: unknown[][];
}

const stage = async (principal: PlatformPrincipal | undefined): Promise<Stage> => {
  const dispatcher = new Dispatcher(new PlatformPermissionChecker());
  const module = identityModule({
    unitOfWork: contextualUnitOfWork,
    stores: inMemoryIdentityStores(),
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

  const invite = (tenantId: string): Promise<string> =>
    runInContext({ tenantId, correlationId: uuidV7(), actor: 'user:lina' }, () =>
      runWithGrants(new Set(['identity.invitation.manage']), async () => {
        const command = { commandName: 'identity.invite-member', email: 'omar@nour.example' };
        const issued = await dispatcher.send<{ invitationId: string }>(command);
        if (!issued.ok) throw new Error('seed failed');
        return issued.value.invitationId;
      }),
    );
  const invitations = { nour: await invite(NOUR), other: await invite(OTHER) };

  const asked: unknown[][] = [];
  const bindings: Record<string, string> = { [`${ISSUER}|org-nour`]: NOUR };
  const pool = {
    query: (_sql: string, values: string[]) => {
      asked.push(values);
      return Promise.resolve({ rows: [{ tenant_id: bindings[values.join('|')] ?? null }] });
    },
  };

  const testing = await Test.createTestingModule({
    controllers: [InvitationAcceptanceController],
    providers: [
      { provide: IdentityDispatcher, useValue: new IdentityDispatcher(dispatcher) },
      { provide: DATABASE_POOL, useValue: pool },
      { provide: APP_GUARD, useClass: AuthenticatedTenantGuard },
    ],
  }).compile();
  const application = testing.createNestApplication();
  // The tenant middleware, for somebody who is a member nowhere: a principal, and no tenant.
  application.use((incoming: { principal?: PlatformPrincipal }, _: unknown, next: () => void) => {
    const remembering = incoming;
    if (principal !== undefined) remembering.principal = principal;
    next();
  });
  configureApplication(application, environment);
  await application.init();
  open.push(application);
  return { server: application.getHttpServer() as Server, invitations, asked };
};

let open: INestApplication[] = [];
afterEach(async () => {
  await Promise.all(open.map((application) => application.close()));
  open = [];
});

const accept = (staged: Stage, invitationId: string): request.Test =>
  request(staged.server).post(`/api/v1/identity/invitations/${invitationId}/acceptance`);

const codeOf = (response: request.Response): [number, string | undefined] => [
  response.status,
  (response.body as { code?: string }).code,
];

describe('accepting an invitation before being a member', () => {
  it('joins the tenant bound to the token organisation, with the checked address', async () => {
    const staged = await stage(principalOf({}));
    const response = await accept(staged, staged.invitations.nour);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ tenantId: NOUR });
    expect(staged.asked).toEqual([[ISSUER, 'org-nour']]);
  });

  it("answers another tenant's invitation as not found, whatever the request names", async () => {
    const staged = await stage(principalOf({}));
    const response = await accept(staged, staged.invitations.other);

    expect(response.status).toBe(404);
  });

  it('refuses an account whose address Identity has not checked', async () => {
    const staged = await stage(principalOf({ email: undefined }));
    const response = await accept(staged, staged.invitations.nour);

    expect(codeOf(response)).toEqual([401, 'work.email_not_verified']);
    expect(staged.asked).toEqual([]);
  });

  it('refuses a checked address that is not the invited one', async () => {
    const staged = await stage(principalOf({ email: 'someone@else.example' }));
    const response = await accept(staged, staged.invitations.nour);

    expect(response.status).toBe(422);
  });

  it('is not found when the organisation is bound to no tenant', async () => {
    const staged = await stage(principalOf({ platformTenantId: 'org-unbound' }));
    const response = await accept(staged, staged.invitations.nour);

    expect(response.status).toBe(404);
  });

  it("uses only the person's own grants: without the accept grant, nothing is accepted", async () => {
    const staged = await stage(principalOf({ permissions: [] }));
    const response = await accept(staged, staged.invitations.nour);

    expect(response.status).toBe(403);
  });

  it('is 401 with no principal at all', async () => {
    const staged = await stage(undefined);
    const response = await accept(staged, staged.invitations.nour);

    expect(response.status).toBe(401);
  });
});
