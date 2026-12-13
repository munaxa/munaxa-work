import 'reflect-metadata';

import request from 'supertest';
import { uuidV7 } from '@work/kernel';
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

/** Ending a leaver's sign-in, and letting them back in (owner decision, 13 Dec 2026). */

afterEach(closeStaged);

describe("ending a member's sign-in", () => {
  it("asks Identity about the member's own account, both ways; an unknown membership is not found", async () => {
    const staged = await stage(
      [
        invited,
        directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }),
        (asked) =>
          asked.path === 'accounts/acct-omar/sign-in-block' && asked.method === 'POST'
            ? { status: 200, body: { accountId: 'acct-omar', blocked: true, sessionsEnded: 2 } }
            : undefined,
        (asked) =>
          asked.path === 'accounts/acct-omar/sign-in-block' && asked.method === 'DELETE'
            ? { status: 200, body: { accountId: 'acct-omar', blocked: false } }
            : undefined,
      ],
      ADMIN,
    );
    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);
    const { membershipId } = added.body as { membershipId: string };
    const path = `/api/v1/identity/members/${membershipId}/sign-in-block`;

    const blocked = await request(staged.server).post(path).set(TOKEN);
    expect([blocked.status, blocked.body]).toEqual([
      200,
      { membershipId, blocked: true, sessionsEnded: 2 },
    ]);
    const allowed = await request(staged.server).delete(path).set(TOKEN);
    expect([allowed.status, allowed.body]).toEqual([
      200,
      { membershipId, blocked: false, sessionsEnded: 0 },
    ]);

    const unknown = await request(staged.server)
      .post(`/api/v1/identity/members/${uuidV7()}/sign-in-block`)
      .set(TOKEN);
    expect(unknown.status).toBe(404);
  });
});
