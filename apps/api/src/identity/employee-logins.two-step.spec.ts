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
  type Route,
} from './employee-logins.fixture.js';

/**
 * Resetting a member's lost two-step sign-in (owner request, 1 Dec 2026). Identity decides who may
 * and audits it; Work asks about its own member's account only, and says why when it is refused.
 */

afterEach(closeStaged);

const answering =
  (status: number, body: unknown): Route =>
  (asked) =>
    asked.path === 'accounts/acct-omar/two-step-reset' && asked.method === 'POST'
      ? { status, body }
      : undefined;

const memberOf = async (staged: Awaited<ReturnType<typeof stage>>): Promise<string> => {
  const added = await request(staged.server)
    .post('/api/v1/identity/employee-logins')
    .set(TOKEN)
    .send(OMAR);
  return (added.body as { membershipId: string }).membershipId;
};

describe("resetting a member's two-step sign-in", () => {
  it("asks Identity about the member's own account and says it is done", async () => {
    const staged = await stage(
      [
        invited,
        directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }),
        answering(200, {
          accountId: 'acct-omar',
          result: 'reset',
          notified: true,
          sessionsEnded: 2,
        }),
      ],
      ADMIN,
    );
    const membershipId = await memberOf(staged);
    const reset = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/two-step-reset`)
      .set(TOKEN);
    expect([reset.status, reset.body]).toEqual([
      200,
      { membershipId, twoStep: 'reset', notified: true },
    ]);

    const unknown = await request(staged.server)
      .post(`/api/v1/identity/members/${uuidV7()}/two-step-reset`)
      .set(TOKEN);
    expect(unknown.status).toBe(404);
  });

  it('says when a second administrator must ask too', async () => {
    const expiresAt = '2026-12-02T12:00:00.000Z';
    const staged = await stage(
      [
        invited,
        directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }),
        answering(202, { accountId: 'acct-omar', result: 'approval-needed', expiresAt }),
      ],
      ADMIN,
    );
    const membershipId = await memberOf(staged);
    const reset = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/two-step-reset`)
      .set(TOKEN);
    expect([reset.status, reset.body]).toEqual([
      200,
      { membershipId, twoStep: 'approval-needed', expiresAt },
    ]);
  });

  it.each([
    ['REAUTHENTICATION_REQUIRED', 403, 403, 'work.two_step_reset_reauthenticate'],
    ['MFA_NOT_ENROLLED', 409, 409, 'work.two_step_not_enrolled'],
    ['SELF_RESET', 403, 403, 'work.two_step_self_reset'],
    ['ACCOUNT_ELSEWHERE', 409, 409, 'work.two_step_reset_elsewhere'],
    ['RESET_DAILY_LIMIT', 429, 429, 'work.two_step_reset_limit'],
    ['TWO_STEP_RESET_UNAVAILABLE', 503, 503, 'work.two_step_reset_unavailable'],
    ['SECOND_ADMINISTRATOR_REQUIRED', 403, 403, 'work.two_step_reset_second_admin'],
  ])("maps Identity's %s to its own code", async (identityCode, status, workStatus, workCode) => {
    const staged = await stage(
      [
        invited,
        directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }),
        answering(status, { code: identityCode }),
      ],
      ADMIN,
    );
    const membershipId = await memberOf(staged);
    const reset = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/two-step-reset`)
      .set(TOKEN);
    expect(codeOf(reset)).toEqual([workStatus, workCode]);
  });

  it('treats an answer Identity does not document as unavailable', async () => {
    const staged = await stage(
      [
        invited,
        directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }),
        answering(200, { accountId: 'acct-omar', result: 'something-else' }),
      ],
      ADMIN,
    );
    const membershipId = await memberOf(staged);
    const reset = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/two-step-reset`)
      .set(TOKEN);
    expect(codeOf(reset)).toEqual([503, 'work.identity_unavailable']);
  });
});
