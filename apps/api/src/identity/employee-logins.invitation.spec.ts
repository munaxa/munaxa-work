import 'reflect-metadata';

import request from 'supertest';
import { uuidV7 } from '@work/kernel';
import { afterEach, describe, expect, it } from 'vitest';

import {
  ADMIN,
  OMAR,
  TOKEN,
  closeStaged,
  codeOf,
  directoryOf,
  invited,
  login,
  stage,
} from './employee-logins.fixture.js';

/** Resending and withdrawing a login invitation (C-1), and admitting a known account (M-4). */

afterEach(closeStaged);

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
      {
        membershipId,
        invitation: 'withdrawn',
        rolesRemoved: ['work-employee'],
        membershipEnded: true,
        linksEnded: 1,
      },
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
