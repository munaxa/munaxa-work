import 'reflect-metadata';

import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { ADMIN, TOKEN, closeStaged, codeOf, stage, type Route } from './employee-logins.fixture.js';

/**
 * New-customer walkthrough E2 (2 Dec 2026): a new organisation administrator could not bring
 * anybody in. "Invite a colleague" gives them one way: an address, a name and one Work role.
 */

afterEach(closeStaged);

const SARA = { email: 'sara@nour.example', displayName: 'Sara Khoury', role: 'work-hr-admin' };

const madeNow: Route = (asked) =>
  asked.method === 'POST' && asked.path === 'accounts'
    ? {
        status: 201,
        body: {
          accountId: 'acct-sara',
          result: 'invited',
          emailVerified: false,
          created: true,
          role: { key: 'work-hr-admin', changed: true },
        },
      }
    : undefined;

describe('inviting a colleague (E2)', () => {
  it('asks Identity as the administrator for the sign-in with the role, and admits the account', async () => {
    const staged = await stage([madeNow], ADMIN);

    const first = await request(staged.server)
      .post('/api/v1/identity/colleagues')
      .set(TOKEN)
      .send({ ...SARA, locale: 'ar' });

    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      accountId: 'acct-sara',
      login: 'invited',
      role: 'work-hr-admin',
    });
    expect(staged.asked[0]).toEqual({
      method: 'POST',
      path: 'accounts',
      body: { email: SARA.email, role: 'work-hr-admin', displayName: 'Sara Khoury', locale: 'ar' },
    });

    // A retry finds the member already admitted: the same membership, nothing new.
    const again = await request(staged.server)
      .post('/api/v1/identity/colleagues')
      .set(TOKEN)
      .send(SARA);
    expect((again.body as { membershipId: string }).membershipId).toBe(
      (first.body as { membershipId: string }).membershipId,
    );
  });

  it('is refused to somebody who does not administer members, before Identity is asked', async () => {
    const staged = await stage([madeNow], {
      grants: ['identity.employee-login.manage', 'identity.membership.read'],
      mfa: true,
    });

    const answer = await request(staged.server)
      .post('/api/v1/identity/colleagues')
      .set(TOKEN)
      .send(SARA);

    expect(answer.status).toBe(403);
    expect(staged.asked).toEqual([]);
  });

  it('never invites the administrator themselves', async () => {
    const staged = await stage([madeNow], {
      ...ADMIN,
      principal: { platformUserId: 'acct-lina', email: 'Lina@nour.example' },
    });

    const answer = await request(staged.server)
      .post('/api/v1/identity/colleagues')
      .set(TOKEN)
      .send({ ...SARA, email: 'lina@nour.example' });

    expect(codeOf(answer)).toEqual([403, 'work.self_assignment_refused']);
    expect(staged.asked).toEqual([]);
  });

  it('takes only a Work role', async () => {
    const staged = await stage([madeNow], ADMIN);

    const answer = await request(staged.server)
      .post('/api/v1/identity/colleagues')
      .set(TOKEN)
      .send({ ...SARA, role: 'docs-admin' });

    expect(answer.status).toBe(400);
    expect(staged.asked).toEqual([]);
  });
});
