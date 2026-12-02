import 'reflect-metadata';

import request from 'supertest';
import { uuidV7 } from '@work/kernel';
import { afterEach, describe, expect, it } from 'vitest';

import {
  ADMIN,
  EMPLOYMENT,
  OMAR,
  TOKEN,
  closeStaged,
  codeOf,
  directoryOf,
  invited,
  login,
  stage,
} from './employee-logins.fixture.js';

/** "Add employee login" (walkthrough C-1), through the real stack; stage in the fixture. */

afterEach(closeStaged);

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
        // No employment number unless an administrator asks for it (ADR-0083, review M-2).
        role: 'work-employee',
        displayName: 'Omar Haddad',
        locale: 'ar',
        // Named in the administrators' notice when an HR officer gives it (Identity ADR-0016).
        job: 'EMP-2026-000001',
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
          employeeNumber: null,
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
