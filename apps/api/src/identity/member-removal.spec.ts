import 'reflect-metadata';

import request from 'supertest';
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
  type Stage,
} from './employee-logins.fixture.js';

/** "Remove from company" for an outside person (owner, 16 Dec 2026). */

afterEach(closeStaged);

const RANA = 'acct-rana';

const holding =
  (accountId: string, roles: readonly string[], identifier = 'rana@nour.example'): Route =>
  (asked) =>
    asked.method === 'GET' && asked.path === `members/${accountId}/roles`
      ? {
          status: 200,
          body: {
            accountId,
            identifier,
            status: 'active',
            roles: roles.map((key) => ({ key, assignedAt: '2026-12-02T09:00:00.000Z' })),
          },
        }
      : undefined;

const takes: Route = (asked) => {
  const match = /^members\/([^/]+)\/roles\/([^/]+)$/.exec(asked.path);
  return asked.method === 'DELETE' && match !== null
    ? { status: 200, body: { accountId: match[1], role: match[2], changed: true } }
    : undefined;
};

/** Identity holding these roles for the account; a DELETE really takes one away. */
const identityHolding = (accountId: string, roles: readonly string[]): Route[] => {
  const held = new Set(roles);
  return [
    (asked) => holding(accountId, [...held])(asked),
    (asked) => {
      const answer = takes(asked);
      if (answer !== undefined) held.delete(asked.path.split('/').at(-1) ?? '');
      return answer;
    },
  ];
};

/** Rana signs in here and holds roles, but has no job: an outside person. */
const admitRana = async (
  routes: Route[],
  session: Parameters<typeof stage>[1] = ADMIN,
): Promise<{ staged: Stage; membershipId: string }> => {
  const staged = await stage(
    [directoryOf({ [RANA]: login(RANA, 'rana@nour.example', false) }), ...routes],
    session,
  );
  const admitted = await request(staged.server)
    .post('/api/v1/identity/members')
    .set(TOKEN)
    .send({ platformUserId: RANA });
  return { staged, membershipId: (admitted.body as { membershipId: string }).membershipId };
};

describe('removing an outside person from the company', () => {
  it('takes away every Work role in Identity, then ends the membership with the reason', async () => {
    const { staged, membershipId } = await admitRana(
      identityHolding(RANA, ['work-payroll-approver', 'work-salary-viewer']),
    );

    const removed = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/removal`)
      .set(TOKEN)
      .send({ reason: 'Test account, no longer needed' });

    expect([removed.status, removed.body]).toEqual([
      200,
      {
        membershipId,
        rolesRemoved: ['work-payroll-approver', 'work-salary-viewer'],
        status: 'ended',
      },
    ]);
    expect(
      staged.asked.filter((asked) => asked.method === 'DELETE').map((asked) => asked.path),
    ).toEqual([
      `members/${RANA}/roles/work-payroll-approver`,
      `members/${RANA}/roles/work-salary-viewer`,
    ]);

    const again = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/removal`)
      .set(TOKEN)
      .send({ reason: 'twice' });
    expect(again.status).toBe(422);
  });

  it('refuses an administrator before anything changes', async () => {
    const { staged, membershipId } = await admitRana([holding(RANA, ['work-org-admin']), takes]);

    const refused = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/removal`)
      .set(TOKEN)
      .send({ reason: 'no' });

    expect(codeOf(refused)).toEqual([422, 'work.remove_administrator']);
    expect(staged.asked.some((asked) => asked.method === 'DELETE')).toBe(false);
  });

  it('refuses the protected owner account even with no roles left (review M-1)', async () => {
    const { staged, membershipId } = await admitRana([
      holding(RANA, [], 'Admin.Tamer@munaxa.com'),
      takes,
    ]);

    const refused = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/removal`)
      .set(TOKEN)
      .send({ reason: 'no' });

    expect(codeOf(refused)).toEqual([422, 'work.remove_protected']);
  });

  it('takes away a role given while the removal ran (review L-2)', async () => {
    let reads = 0;
    const { staged, membershipId } = await admitRana([
      (asked) => {
        if (asked.method !== 'GET' || asked.path !== `members/${RANA}/roles`) return undefined;
        reads += 1;
        return holding(RANA, reads === 1 ? ['work-salary-viewer'] : ['work-manager'])(asked);
      },
      takes,
    ]);

    const removed = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/removal`)
      .set(TOKEN)
      .send({ reason: 'gone' });

    expect(removed.status).toBe(200);
    expect(
      staged.asked.filter((asked) => asked.method === 'DELETE').map((asked) => asked.path),
    ).toEqual([`members/${RANA}/roles/work-salary-viewer`, `members/${RANA}/roles/work-manager`]);
  });

  it('refuses one’s own account before any role is taken (review L-1)', async () => {
    const { staged, membershipId } = await admitRana(identityHolding(RANA, ['work-manager']), {
      ...ADMIN,
      principal: { platformUserId: RANA },
    });

    const refused = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/removal`)
      .set(TOKEN)
      .send({ reason: 'me' });

    expect(codeOf(refused)).toEqual([422, 'work.remove_self']);
    expect(staged.asked.some((asked) => asked.method === 'DELETE')).toBe(false);
  });

  it('refuses an employee: they leave through their employment', async () => {
    const staged = await stage(
      [
        invited,
        directoryOf({ 'acct-omar': login('acct-omar', OMAR.email) }),
        holding('acct-omar', ['work-employee']),
        takes,
      ],
      ADMIN,
    );
    const added = await request(staged.server)
      .post('/api/v1/identity/employee-logins')
      .set(TOKEN)
      .send(OMAR);
    const { membershipId } = added.body as { membershipId: string };

    const refused = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/removal`)
      .set(TOKEN)
      .send({ reason: 'left' });

    expect(codeOf(refused)).toEqual([422, 'work.remove_has_job']);
    expect(staged.asked.some((asked) => asked.method === 'DELETE')).toBe(false);
  });

  it('keeps the membership when Identity refuses a role, so it can be tried again', async () => {
    let refusing = true;
    const { staged, membershipId } = await admitRana([
      (asked) => holding(RANA, refusing ? ['work-payroll-approver'] : [])(asked),
      (asked) =>
        refusing && asked.method === 'DELETE'
          ? { status: 403, body: { code: 'reauthentication-required' } }
          : undefined,
      takes,
    ]);
    const path = `/api/v1/identity/members/${membershipId}/removal`;

    const refused = await request(staged.server).post(path).set(TOKEN).send({ reason: 'gone' });
    expect(refused.status).toBeGreaterThanOrEqual(400);

    refusing = false;
    const removed = await request(staged.server).post(path).set(TOKEN).send({ reason: 'gone' });
    expect([removed.status, (removed.body as { status?: string }).status]).toEqual([200, 'ended']);
  });

  it('needs a reason and the administrator permission', async () => {
    const { staged, membershipId } = await admitRana([holding(RANA, []), takes]);
    const empty = await request(staged.server)
      .post(`/api/v1/identity/members/${membershipId}/removal`)
      .set(TOKEN)
      .send({ reason: '' });
    expect(empty.status).toBe(400);

    const hr = await stage([holding(RANA, []), takes], {
      grants: ['identity.employee-login.manage'],
      mfa: true,
    });
    const forbidden = await request(hr.server)
      .post(`/api/v1/identity/members/${membershipId}/removal`)
      .set(TOKEN)
      .send({ reason: 'x' });
    expect(forbidden.status).toBe(403);
  });
});
