import 'reflect-metadata';

import request from 'supertest';
import { EMPLOYMENT_HAS_ANOTHER_LOGIN, type IdentityDispatcher } from '@work/identity';
import { err, runInContext, success, uuidV7 } from '@work/kernel';
import type { Request } from 'express';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ADMIN,
  EMPLOYMENT,
  OMAR,
  OTHER_EMPLOYMENT,
  TENANT,
  TOKEN,
  closeStaged,
  codeOf,
  directoryOf,
  existing,
  invited,
  login,
  stage,
  undone,
  type Route,
} from './employee-logins.fixture.js';
import { EmployeeLoginsService } from './employee-logins.service.js';
import type { IdentityAccountsClient } from './identity-accounts.client.js';
import { runWithGrants } from './request-grants.js';

/** "Add employee login" against Work security review 02 (S2-2, S2-6, S2-7) and the job card read. */

afterEach(closeStaged);

const LINA = { platformUserId: 'acct-lina', email: 'lina@nour.example' };
const add = (server: Parameters<typeof request>[0], body: Record<string, unknown> = OMAR) =>
  request(server).post('/api/v1/identity/employee-logins').set(TOKEN).send(body);
const loginOf = (server: Parameters<typeof request>[0], employmentId = EMPLOYMENT) =>
  request(server).get(`/api/v1/identity/employments/${employmentId}/login`).set(TOKEN);

describe('S2-2: never the caller, never an account somebody already uses', () => {
  it("refuses the administrator's own address before Identity is asked", async () => {
    const staged = await stage([invited], { ...ADMIN, principal: LINA });
    const response = await add(staged.server, { ...OMAR, email: 'LINA@Nour.example' });

    expect(codeOf(response)).toEqual([403, 'work.self_assignment_refused']);
    expect(staged.asked).toEqual([]);
  });

  it("refuses when Identity answers the caller's own account, and takes the role back", async () => {
    const staged = await stage([existing('acct-lina', true), undone], {
      ...ADMIN,
      principal: LINA,
    });
    const response = await add(staged.server, { ...OMAR, email: 'l.haddad@nour.example' });

    expect(codeOf(response)).toEqual([403, 'work.self_assignment_refused']);
    expect(staged.asked.map((asked) => `${asked.method} ${asked.path}`)).toEqual([
      'POST accounts',
      'DELETE members/acct-lina/roles/work-employee',
    ]);
    expect((await loginOf(staged.server)).body).toEqual({
      employmentId: EMPLOYMENT,
      hasLogin: false,
    });
  });

  it('refuses an account in use, undoing only a role this request gave', async () => {
    const gave = await stage([existing('acct-cfo', true), undone], ADMIN);
    expect(codeOf(await add(gave.server))).toEqual([409, 'work.login_in_use_elsewhere']);
    expect(gave.asked.map((asked) => asked.method)).toEqual(['POST', 'DELETE']);
    expect((await loginOf(gave.server)).body).toMatchObject({ hasLogin: false });

    const held = await stage([existing('acct-cfo', false), undone], ADMIN);
    expect(codeOf(await add(held.server))).toEqual([409, 'work.login_in_use_elsewhere']);
    expect(held.asked.map((asked) => asked.method)).toEqual(['POST']);
  });

  it("maps Identity's day's allowance to its own code", async () => {
    const staged = await stage(
      [() => ({ status: 429, body: { code: 'NEW_ACCOUNT_LIMIT' } })],
      ADMIN,
    );
    expect(codeOf(await add(staged.server))).toEqual([429, 'work.login_daily_limit']);
  });
});

describe('the job card: GET /identity/employments/{employmentId}/login', () => {
  it('answers who signs in as the job, and nothing for a job without one', async () => {
    const staged = await stage(
      [invited, directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) })],
      ADMIN,
    );
    const added = await add(staged.server);
    const { membershipId } = added.body as { membershipId: string };

    expect((await loginOf(staged.server)).body).toEqual({
      employmentId: EMPLOYMENT,
      hasLogin: true,
      membershipId,
      memberStatus: 'active',
      email: OMAR.email,
      employeeNumber: null,
      displayName: 'Omar Haddad',
      emailVerified: false,
      invitationPending: true,
      accountStatus: 'active',
    });
    expect((await loginOf(staged.server, OTHER_EMPLOYMENT)).body).toEqual({
      employmentId: OTHER_EMPLOYMENT,
      hasLogin: false,
    });
    expect((await loginOf(staged.server, uuidV7())).body).toMatchObject({ hasLogin: false });
  });

  it('needs identity.membership.read, and a well-formed id', async () => {
    const staged = await stage([], { grants: ['employment.employment.read'], mfa: true });
    expect((await loginOf(staged.server)).status).toBe(403);
    const reader = await stage([], { grants: ['identity.membership.read'], mfa: false });
    expect((await loginOf(reader.server)).body).toMatchObject({ hasLogin: false });
    expect((await loginOf(reader.server, 'not-a-uuid')).status).toBe(400);
  });
});

describe('S2-7: withdrawing ends the login in Work too', () => {
  it('ends the membership and the link, so a corrected address can be added', async () => {
    const accountFor: Record<string, string> = {
      [OMAR.email]: 'acct-omar',
      'omar.haddad@nour.example': 'acct-omar2',
    };
    const invitedAs: Route = (asked) =>
      asked.method === 'POST' && asked.path === 'accounts'
        ? {
            status: 201,
            body: {
              accountId: accountFor[(asked.body as { email: string }).email],
              result: 'invited',
              emailVerified: false,
              created: true,
            },
          }
        : undefined;
    const staged = await stage(
      [
        invitedAs,
        undone,
        directoryOf({
          'acct-omar': login('acct-omar', OMAR.email),
          'acct-omar2': login('acct-omar2', 'omar.haddad@nour.example'),
        }),
      ],
      ADMIN,
    );
    const first = await add(staged.server);
    const { membershipId } = first.body as { membershipId: string };

    const withdrawn = await request(staged.server)
      .delete(`/api/v1/identity/members/${membershipId}/login-invitation`)
      .set(TOKEN);
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body).toMatchObject({
      invitation: 'withdrawn',
      membershipEnded: true,
      linksEnded: 1,
    });
    expect((await loginOf(staged.server)).body).toMatchObject({ hasLogin: false });

    const corrected = await add(staged.server, { ...OMAR, email: 'omar.haddad@nour.example' });
    expect(corrected.status).toBe(201);
    expect((await loginOf(staged.server)).body).toMatchObject({
      hasLogin: true,
      email: 'omar.haddad@nour.example',
    });
  });
});

describe('S2-6: an account this request made is withdrawn when Work refuses', () => {
  const service = (
    refusal: unknown,
    created: boolean,
    memberHere: unknown = null,
    membership: unknown = success(memberHere),
  ) => {
    const calls: string[] = [];
    const identity = {
      addLogin: () =>
        Promise.resolve({
          accountId: 'acct-new',
          result: 'invited',
          emailVerified: false,
          created,
        }),
      directory: () => Promise.resolve([]),
      withdrawInvitation: (_: unknown, id: string) => {
        calls.push(`withdraw ${id}`);
        return Promise.resolve({ rolesRemoved: ['work-employee'] });
      },
      change: () => Promise.resolve(calls.push('change')),
    } as unknown as IdentityAccountsClient;
    const dispatcher = {
      ask: (query: { queryName: string }) =>
        Promise.resolve(
          query.queryName === 'employment.read-employment'
            ? success({ employment: { employmentNumber: 'EMP-2026-000001' } })
            : query.queryName === 'identity.account-membership'
              ? membership
              : success([]),
        ),
      send: () => Promise.resolve(refusal),
    } as unknown as IdentityDispatcher;
    return { logins: new EmployeeLoginsService(dispatcher, identity), calls };
  };
  const asAdmin = <T>(work: () => Promise<T>): Promise<T> =>
    runInContext({ tenantId: TENANT, correlationId: uuidV7(), actor: 'user:lina' }, () =>
      runWithGrants(
        new Set(['identity.employee-login.manage', 'identity.membership.manage']),
        work,
      ),
    );
  const incoming = { get: () => 'Bearer token' } as unknown as Request;

  it('withdraws the account it made when the job was taken in between', async () => {
    const { logins, calls } = service(
      err({ kind: 'conflict', reason: EMPLOYMENT_HAS_ANOTHER_LOGIN }),
      true,
    );
    await expect(
      asAdmin(() => logins.add(incoming, { employmentId: EMPLOYMENT, email: OMAR.email })),
    ).rejects.toMatchObject({ status: 409 });
    expect(calls).toEqual(['withdraw acct-new']);
  });

  it('leaves an account it did not make alone', async () => {
    const { logins, calls } = service(
      err({ kind: 'conflict', reason: EMPLOYMENT_HAS_ANOTHER_LOGIN }),
      false,
    );
    await expect(
      asAdmin(() => logins.add(incoming, { employmentId: EMPLOYMENT, email: OMAR.email })),
    ).rejects.toMatchObject({ status: 409 });
    expect(calls).toEqual([]);
  });
  it('A1-6: leaves alone an account another request has meanwhile made a member here', async () => {
    const { logins, calls } = service(
      err({ kind: 'conflict', reason: EMPLOYMENT_HAS_ANOTHER_LOGIN }),
      true,
      { membershipId: 'membership-from-r2' },
    );
    await expect(
      asAdmin(() => logins.add(incoming, { employmentId: EMPLOYMENT, email: OMAR.email })),
    ).rejects.toMatchObject({ status: 409 });
    expect(calls).toEqual([]);
  });

  it('L-3: an undo whose membership check failed is recorded as failed, not as done', async () => {
    const logged = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    try {
      const { logins, calls } = service(
        err({ kind: 'conflict', reason: EMPLOYMENT_HAS_ANOTHER_LOGIN }),
        true,
        null,
        err({ kind: 'unavailable', reason: 'identity.store_unavailable' }),
      );
      await expect(
        asAdmin(() => logins.add(incoming, { employmentId: EMPLOYMENT, email: OMAR.email })),
      ).rejects.toMatchObject({ status: 409 });
      expect(calls).toEqual([]);
      const events = logged.mock.calls.map(([line]) => JSON.parse(String(line)) as object);
      expect(events).toContainEqual(
        expect.objectContaining({ action: 'undo', subject: 'acct-new', outcome: 'failed' }),
      );
    } finally {
      logged.mockRestore();
    }
  });
});
