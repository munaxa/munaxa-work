import 'reflect-metadata';

import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import {
  ADMIN,
  OMAR,
  TOKEN,
  closeStaged,
  directoryOf,
  invited,
  login,
  stage,
} from './employee-logins.fixture.js';

/**
 * Walkthrough F5 (2 Dec 2026): the HR officer gives a new hire a login with
 * `identity.employee-login.manage`, without `identity.membership.manage`. Identity holds them to
 * `work-employee` and to accounts holding nothing else; Work lets them reach the login routes only,
 * never the two-step reset or the role routes.
 */

afterEach(closeStaged);

const HR_OFFICER = {
  grants: [
    'identity.employee-login.manage',
    'identity.membership.read',
    'identity.employment-link.read',
    'employment.employment.read',
  ],
  mfa: true,
};

const withdrawn = {
  status: 200,
  body: { accountId: 'acct-omar', revoked: true, rolesRemoved: ['work-employee'] },
};

describe('an HR officer giving an employee login (F5)', () => {
  it('adds, resends and withdraws the login, and Identity is asked as them', async () => {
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
            ? withdrawn
            : undefined,
      ],
      HR_OFFICER,
    );

    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ role: 'work-employee', created: true });
    const { membershipId } = added.body as { membershipId: string };
    const path = `/api/v1/identity/members/${membershipId}/login-invitation`;

    expect((await request(staged.server).post(path).set(TOKEN)).status).toBe(200);
    const ended = await request(staged.server).delete(path).set(TOKEN);
    expect(ended.status).toBe(200);
    expect(ended.body).toMatchObject({ membershipEnded: true });
  });

  it('is refused the two-step reset, and Identity is never asked for it', async () => {
    const staged = await stage(
      [invited, directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) })],
      HR_OFFICER,
    );
    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);
    const { membershipId } = added.body as { membershipId: string };

    const reset = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/two-step-reset`)
      .set(TOKEN);

    expect(reset.status).toBe(403);
    expect(staged.asked.some((asked) => asked.path.endsWith('/two-step-reset'))).toBe(false);
  });

  it('is refused work.mfa_required without a second factor, before Identity is asked', async () => {
    const staged = await stage([invited], { ...HR_OFFICER, mfa: false });
    const response = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);

    expect(response.status).toBe(403);
    expect(staged.asked).toEqual([]);
  });
});

describe('a member administrator without the employee-login grant', () => {
  it('cannot add an employee login: the grant is what the route asks for', async () => {
    const staged = await stage([invited], {
      ...ADMIN,
      grants: ADMIN.grants.filter((grant) => grant !== 'identity.employee-login.manage'),
    });
    const response = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);

    expect(response.status).toBe(403);
    expect(staged.asked).toEqual([]);
  });
});
