import 'reflect-metadata';

import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import {
  ADMIN,
  OMAR,
  OTHER_EMPLOYMENT,
  TOKEN,
  closeStaged,
  directoryOf,
  invited,
  login,
  stage,
  type Route,
} from './employee-logins.fixture.js';

/**
 * Walkthrough F5 (2 Dec 2026): the HR officer gives a new hire a login with
 * `identity.employee-login.manage`, without `identity.membership.manage`. Identity holds them to
 * `work-employee` and to accounts holding nothing else, and emails the administrators every login
 * and setup code they give (owner decisions of 2 Dec 2026). Work lets them reach the login and
 * setup-code routes only, never the employment number, the two-step reset or the role routes.
 */

afterEach(closeStaged);

const HR_OFFICER = {
  grants: [
    'identity.employee-login.manage',
    'identity.membership.read',
    'identity.employment-link.read',
    'employment.employment.read',
    'people.person.read',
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

  it('invites only an address on the HR record (review H-1), and nothing is asked of Identity', async () => {
    const staged = await stage([invited], HR_OFFICER);
    const ownAddress = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send({ ...OMAR, email: 'hr.officer@gmail.example' });
    const noneOnRecord = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send({ ...OMAR, employmentId: OTHER_EMPLOYMENT });

    for (const response of [ownAddress, noneOnRecord]) {
      expect(response.status).toBe(403);
      expect((response.body as { code?: string }).code).toBe('work.login_email_not_on_record');
    }
    expect(staged.asked).toEqual([]);
  });

  it('gives a setup code (owner decision, 2 Dec), but sets no employment number', async () => {
    const issued: Route = (asked) =>
      asked.method === 'POST' && asked.path === 'accounts/acct-omar/setup-code'
        ? {
            status: 200,
            body: {
              accountId: 'acct-omar',
              code: '48213907',
              expiresAt: '2026-12-05T09:00:00.000Z',
              organisation: 'nour-bakery',
              employeeNumber: 'EMP-2026-000001',
            },
          }
        : undefined;
    const staged = await stage(
      [invited, directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }), issued],
      HR_OFFICER,
    );
    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);
    const { membershipId } = added.body as { membershipId: string };
    // Identity holds HR to employee logins and emails the administrators (Identity ADR-0016).
    const code = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/setup-code`)
      .set(TOKEN);
    expect(code.status).toBe(200);
    expect(staged.asked.some((asked) => asked.path.endsWith('/setup-code'))).toBe(true);

    const number = await request(staged.server)
      .post(`/api/v1/identity/employments/${OMAR.employmentId}/login/employee-number`)
      .set(TOKEN);
    expect(number.status).toBe(403);
    const undo = await request(staged.server)
      .delete(`/api/v1/identity/employments/${OMAR.employmentId}/login/employee-number`)
      .set(TOKEN);
    expect(undo.status).toBe(403);
    expect(staged.asked.some((asked) => asked.path.includes('employee-number'))).toBe(false);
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
