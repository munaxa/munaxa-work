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
  type Route,
} from './employee-logins.fixture.js';

/**
 * Staff sign in with the organisation, their employment number and their password (ADR-0083,
 * owner request 2 Dec 2026: "not all workplaces have emails"). Work sends the job's number with
 * every new login; a person with no email gets a login by number only, and their administrator
 * gives them a one-time setup code (owner decision 2 Dec 2026). Identity decides and audits.
 */

afterEach(closeStaged);

const NUMBER = 'EMP-2026-000001';

/** Identity adding a login with no email address. */
const withoutEmail: Route = (asked) =>
  asked.method === 'POST' && asked.path === 'accounts'
    ? {
        status: 201,
        body: {
          accountId: 'acct-salma',
          result: 'without-email',
          emailVerified: false,
          created: true,
          employeeNumber: NUMBER,
        },
      }
    : undefined;

const byNumber = (pending = true): Record<string, unknown> => ({
  accountId: 'acct-salma',
  email: null,
  employeeNumber: NUMBER,
  displayName: 'Salma Odeh',
  status: 'active',
  emailVerified: false,
  invitationPending: pending,
});

const SALMA = { employmentId: EMPLOYMENT, locale: 'ar' };

describe('a login with no email address', () => {
  it('is added with the job’s employment number only, and listed with no address', async () => {
    const staged = await stage([withoutEmail, directoryOf({ 'acct-salma': byNumber() })], ADMIN);
    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(SALMA);
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({
      accountId: 'acct-salma',
      login: 'without-email',
      employeeNumber: NUMBER,
      created: true,
    });
    expect(staged.asked[0]).toEqual({
      method: 'POST',
      path: 'accounts',
      body: { employeeNumber: NUMBER, role: 'work-employee', locale: 'ar', job: NUMBER },
    });

    const { membershipId } = added.body as { membershipId: string };
    const listed = await request(staged.server)
      .get(`/api/v1/identity/member-sign-ins?membershipIds=${membershipId}`)
      .set(TOKEN);
    expect(listed.body).toMatchObject({
      members: [{ membershipId, email: null, employeeNumber: NUMBER, invitationPending: true }],
    });

    // A retry answers what the first request made, without asking Identity to add again.
    const before = staged.asked.filter((asked) => asked.method === 'POST').length;
    const again = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(SALMA);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({
      membershipId,
      login: 'without-email',
      employeeNumber: NUMBER,
    });
    expect(staged.asked.filter((asked) => asked.method === 'POST').length).toBe(before);
  });

  it('passes Identity’s refusal of a number another sign-in holds', async () => {
    const taken: Route = (asked) =>
      asked.method === 'POST' && asked.path === 'accounts'
        ? { status: 409, body: { code: 'EMPLOYEE_NUMBER_TAKEN' } }
        : undefined;
    const staged = await stage([taken], ADMIN);
    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(SALMA);
    expect(codeOf(added)).toEqual([409, 'work.employee_number_taken']);
  });
});

describe('a setup code', () => {
  const issued: Route = (asked) =>
    asked.method === 'POST' && asked.path === 'accounts/acct-salma/setup-code'
      ? {
          status: 200,
          body: {
            accountId: 'acct-salma',
            code: '48213907',
            expiresAt: '2026-12-05T09:00:00.000Z',
            organisation: 'nour-bakery',
            employeeNumber: NUMBER,
          },
        }
      : undefined;

  const memberOf = async (staged: Awaited<ReturnType<typeof stage>>): Promise<string> => {
    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(SALMA);
    return (added.body as { membershipId: string }).membershipId;
  };

  it('is asked of Identity for the member’s own account, shown once and not cached', async () => {
    const staged = await stage(
      [withoutEmail, directoryOf({ 'acct-salma': byNumber() }), issued],
      ADMIN,
    );
    const membershipId = await memberOf(staged);
    const code = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/setup-code`)
      .set(TOKEN);
    expect(code.status).toBe(200);
    expect(code.headers['cache-control']).toBe('no-store');
    expect(code.body).toEqual({
      membershipId,
      code: '48213907',
      expiresAt: '2026-12-05T09:00:00.000Z',
      organisation: 'nour-bakery',
      employeeNumber: NUMBER,
    });

    const unknown = await request(staged.server)
      .post(`/api/v1/identity/members/${uuidV7()}/setup-code`)
      .set(TOKEN);
    expect(unknown.status).toBe(404);
  });

  it.each([
    [403, 'REAUTHENTICATION_REQUIRED', 'work.setup_code_reauthenticate'],
    [409, 'ACCOUNT_HAS_EMAIL', 'work.setup_code_has_email'],
    [409, 'PRIVILEGED_ACCOUNT', 'work.setup_code_privileged'],
    [429, 'SETUP_CODE_DAILY_LIMIT', 'work.setup_code_limit'],
    [503, 'SETUP_CODE_UNAVAILABLE', 'work.setup_code_unavailable'],
  ])('maps Identity’s %s %s to its own code', async (status, identityCode, workCode) => {
    const refused: Route = (asked) =>
      asked.path === 'accounts/acct-salma/setup-code'
        ? { status, body: { code: identityCode } }
        : undefined;
    const staged = await stage(
      [withoutEmail, directoryOf({ 'acct-salma': byNumber() }), refused],
      ADMIN,
    );
    const membershipId = await memberOf(staged);
    const answer = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/setup-code`)
      .set(TOKEN);
    expect(codeOf(answer)).toEqual([status, workCode]);
  });

  it('treats a malformed code from Identity as unavailable, never shows it', async () => {
    const odd: Route = (asked) =>
      asked.path === 'accounts/acct-salma/setup-code'
        ? {
            status: 200,
            body: {
              accountId: 'acct-salma',
              code: 'abc',
              expiresAt: 'x',
              organisation: 'o',
              employeeNumber: NUMBER,
            },
          }
        : undefined;
    const staged = await stage(
      [withoutEmail, directoryOf({ 'acct-salma': byNumber() }), odd],
      ADMIN,
    );
    const membershipId = await memberOf(staged);
    const answer = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/setup-code`)
      .set(TOKEN);
    expect(codeOf(answer)).toEqual([503, 'work.identity_unavailable']);
  });
});

describe('an existing login signs in with the employment number too', () => {
  it('asks Identity to give the job’s holder the job’s number', async () => {
    const numbered: Route = (asked) =>
      asked.method === 'PUT' && asked.path === 'accounts/acct-omar/employee-number'
        ? { status: 200, body: { accountId: 'acct-omar', employeeNumber: NUMBER, changed: true } }
        : undefined;
    const staged = await stage(
      [invited, directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }), numbered],
      ADMIN,
    );
    await request(staged.server).post('/api/v1/identity/employee-logins').set(TOKEN).send(OMAR);
    const answer = await request(staged.server)
      .post(`/api/v1/identity/employments/${EMPLOYMENT}/login/employee-number`)
      .set(TOKEN);
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({
      employmentId: EMPLOYMENT,
      employeeNumber: NUMBER,
      changed: true,
    });
    expect(staged.asked.at(-1)).toEqual({
      method: 'PUT',
      path: 'accounts/acct-omar/employee-number',
      body: { employeeNumber: NUMBER },
    });
  });

  it('is not found for a job with no login', async () => {
    const staged = await stage([], ADMIN);
    const answer = await request(staged.server)
      .post(`/api/v1/identity/employments/${EMPLOYMENT}/login/employee-number`)
      .set(TOKEN);
    expect(codeOf(answer)).toEqual([404, 'work.employment_has_no_login']);
  });
});

describe('undo: a login stops signing in with the employee number (owner pick 10 Dec 2026)', () => {
  it('asks Identity to take the number away from the job’s holder', async () => {
    const removed: Route = (asked) =>
      asked.method === 'PUT' && asked.path === 'accounts/acct-omar/employee-number'
        ? { status: 200, body: { accountId: 'acct-omar', employeeNumber: null, changed: true } }
        : undefined;
    const staged = await stage(
      [invited, directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }), removed],
      ADMIN,
    );
    await request(staged.server).post('/api/v1/identity/employee-logins').set(TOKEN).send(OMAR);
    const answer = await request(staged.server)
      .delete(`/api/v1/identity/employments/${EMPLOYMENT}/login/employee-number`)
      .set(TOKEN);
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({
      employmentId: EMPLOYMENT,
      employeeNumber: null,
      changed: true,
    });
    expect(staged.asked.at(-1)).toEqual({
      method: 'PUT',
      path: 'accounts/acct-omar/employee-number',
      body: { employeeNumber: null },
    });
  });

  it('passes Identity’s refusal for a login whose number is its only sign-in name', async () => {
    const required: Route = (asked) =>
      asked.method === 'PUT' && asked.path === 'accounts/acct-omar/employee-number'
        ? { status: 409, body: { code: 'EMPLOYEE_NUMBER_REQUIRED' } }
        : undefined;
    const staged = await stage(
      [invited, directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }), required],
      ADMIN,
    );
    await request(staged.server).post('/api/v1/identity/employee-logins').set(TOKEN).send(OMAR);
    const answer = await request(staged.server)
      .delete(`/api/v1/identity/employments/${EMPLOYMENT}/login/employee-number`)
      .set(TOKEN);
    expect(codeOf(answer)).toEqual([409, 'work.employee_number_required']);
  });

  it('is not found for a job with no login', async () => {
    const staged = await stage([], ADMIN);
    const answer = await request(staged.server)
      .delete(`/api/v1/identity/employments/${EMPLOYMENT}/login/employee-number`)
      .set(TOKEN);
    expect(codeOf(answer)).toEqual([404, 'work.employment_has_no_login']);
  });
});
