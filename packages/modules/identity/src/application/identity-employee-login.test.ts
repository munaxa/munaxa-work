import { describe, expect, it } from 'vitest';
import { runInContext, uuidV7 } from '@work/kernel';
import { assertSucceeded } from '@work/testing';

import {
  EMPLOYEE_LOGIN_IS_CALLER,
  EMPLOYMENT_HAS_ANOTHER_LOGIN,
} from './employee-login.use-case.js';
import { EMPLOYMENT_LINK_IS_CALLER } from './employment-linking.use-case.js';
import { inMemoryIdentityStores } from './in-memory-stores.js';
import {
  TENANT_A,
  asTenant,
  ask,
  harnessFor,
  harnessWithStores,
  joinedMemberAs,
  send,
  type Harness,
} from './identity-test-harness.js';

/**
 * "Add employee login", the Work half, against Work security review 02: never the caller's own
 * account (S2-2), primary only for a member holding no other job (S2-2), withdrawal ending the
 * membership and its jobs (S2-7), and the job card's read.
 */

const addLogin = (harness: Harness, platformUserId: string, employmentId: string) =>
  send<{ membershipId: string; linkId: string }>(harness, {
    commandName: 'identity.add-employee-login',
    platformUserId,
    employmentId,
  });

const jobsOf = async (harness: Harness, membershipId: string) =>
  assertSucceeded(
    await ask<{ employments: readonly { employmentId: string; isPrimary: boolean }[] }>(harness, {
      queryName: 'identity.describe-member',
      membershipId,
    }),
  ).employments;

describe('identity.add-employee-login (review 02)', () => {
  it("refuses the caller's own account, by the workforce user the request resolved to", async () => {
    const harness = harnessFor(TENANT_A);
    const lina = await asTenant(TENANT_A, () =>
      joinedMemberAs(harness, 'lina@nour.example', 'platform-lina'),
    );
    const refused = await runInContext(
      {
        tenantId: TENANT_A,
        correlationId: uuidV7(),
        actor: `user:${lina.workforceUserId}`,
        userId: lina.workforceUserId,
      },
      () => addLogin(harness, 'platform-lina', uuidV7()),
    );

    expect(refused).toEqual({
      ok: false,
      error: { kind: 'conflict', reason: EMPLOYEE_LOGIN_IS_CALLER },
    });
    await asTenant(TENANT_A, async () => {
      expect(await jobsOf(harness, lina.membershipId)).toEqual([]);
    });
  });

  it('makes the new job primary only when the member holds no other job', async () => {
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const first = assertSucceeded(await addLogin(harness, 'platform-omar', uuidV7()));
      expect((await jobsOf(harness, first.membershipId)).map((job) => job.isPrimary)).toEqual([
        true,
      ]);

      const sara = await joinedMemberAs(harness, 'sara@nour.example', 'platform-sara');
      assertSucceeded(
        await send(harness, {
          commandName: 'identity.link-employment',
          membershipId: sara.membershipId,
          employmentId: uuidV7(),
          isPrimary: false,
        }),
      );
      assertSucceeded(await addLogin(harness, 'platform-sara', uuidV7()));
      expect((await jobsOf(harness, sara.membershipId)).map((job) => job.isPrimary)).toEqual([
        false,
        false,
      ]);
    });
  });
});

describe('identity.withdraw-employee-login and identity.employment-login', () => {
  it('ends the membership and every job it holds, once; the job then has no login', async () => {
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const employmentId = uuidV7();
      const added = assertSucceeded(await addLogin(harness, 'platform-omar', employmentId));
      expect(
        assertSucceeded(
          await ask(harness, { queryName: 'identity.employment-login', employmentId }),
        ),
      ).toEqual({
        membershipId: added.membershipId,
        platformUserId: 'platform-omar',
        membershipStatus: 'active',
      });

      const withdraw = () =>
        send(harness, {
          commandName: 'identity.withdraw-employee-login',
          membershipId: added.membershipId,
        });
      expect(assertSucceeded(await withdraw())).toEqual({
        membershipId: added.membershipId,
        linksEnded: 1,
        membershipEnded: true,
      });
      expect(assertSucceeded(await withdraw())).toEqual({
        membershipId: added.membershipId,
        linksEnded: 0,
        membershipEnded: false,
      });
      expect(
        assertSucceeded(
          await ask(harness, { queryName: 'identity.employment-login', employmentId }),
        ),
      ).toBeNull();

      // The same person may be added again: the ended membership is readmitted.
      assertSucceeded(await addLogin(harness, 'platform-omar', employmentId));
    });
  });

  it('answers nothing for an unknown job, and needs identity.membership.read', async () => {
    const harness = harnessFor(TENANT_A, ['identity.membership.manage']);
    const refused = await asTenant(TENANT_A, () =>
      ask(harness, { queryName: 'identity.employment-login', employmentId: uuidV7() }),
    );
    expect(refused).toMatchObject({ ok: false, error: { kind: 'forbidden' } });
    const reader = harnessFor(TENANT_A, ['identity.membership.read']);
    expect(
      await asTenant(TENANT_A, () =>
        ask(reader, { queryName: 'identity.employment-login', employmentId: uuidV7() }),
      ),
    ).toEqual({ ok: true, value: null });
  });
});

describe('identity.link-employment and make-employment-primary (review 02 Addendum 1, P-1)', () => {
  const as = <T>(
    member: { workforceUserId: string; membershipId: string },
    work: () => Promise<T>,
  ) =>
    runInContext(
      {
        tenantId: TENANT_A,
        correlationId: uuidV7(),
        actor: `user:${member.workforceUserId}`,
        userId: member.workforceUserId,
        membershipId: member.membershipId,
      },
      work,
    );
  const linkJob = (harness: Harness, membershipId: string, employmentId: string) =>
    send<{ linkId: string }>(harness, {
      commandName: 'identity.link-employment',
      membershipId,
      employmentId,
      isPrimary: true,
    });

  it("refuses linking a job to the caller's own membership, and making their own link primary", async () => {
    const harness = harnessFor(TENANT_A);
    const { lina, sara } = await asTenant(TENANT_A, async () => ({
      lina: await joinedMemberAs(harness, 'lina@nour.example', 'platform-lina'),
      sara: await joinedMemberAs(harness, 'sara@nour.example', 'platform-sara'),
    }));
    const cfoJob = uuidV7();

    expect(await as(lina, () => linkJob(harness, lina.membershipId, cfoJob))).toEqual({
      ok: false,
      error: { kind: 'conflict', reason: EMPLOYMENT_LINK_IS_CALLER },
    });
    await asTenant(TENANT_A, async () => {
      expect(await jobsOf(harness, lina.membershipId)).toEqual([]);
    });

    // A link another administrator made for Lina: she cannot promote it herself either.
    const own = assertSucceeded(
      await as(sara, () => linkJob(harness, lina.membershipId, uuidV7())),
    );
    expect(
      await as(lina, () =>
        send(harness, {
          commandName: 'identity.make-employment-primary',
          linkId: own.linkId,
          expectedVersion: 1,
        }),
      ),
    ).toEqual({ ok: false, error: { kind: 'conflict', reason: EMPLOYMENT_LINK_IS_CALLER } });
  });

  it('refuses giving a job another active member holds to a second person', async () => {
    const harness = harnessFor(TENANT_A);
    const cfoJob = uuidV7();
    await asTenant(TENANT_A, async () => {
      const cfo = await joinedMemberAs(harness, 'cfo@nour.example', 'platform-cfo');
      const other = await joinedMemberAs(harness, 'omar@nour.example', 'platform-omar');
      assertSucceeded(await linkJob(harness, cfo.membershipId, cfoJob));

      expect(await linkJob(harness, other.membershipId, cfoJob)).toEqual({
        ok: false,
        error: { kind: 'conflict', reason: EMPLOYMENT_HAS_ANOTHER_LOGIN },
      });
      expect(await jobsOf(harness, other.membershipId)).toEqual([]);
      // Anyone else's own, unheld job is still linked as before.
      assertSucceeded(await linkJob(harness, other.membershipId, uuidV7()));
    });
  });

  /**
   * Two requests at once both read "nobody holds it" (Addendum 2, L-2). Here the read is made to
   * answer that, as it would for the request that read before the other inserted: the one-holder
   * index refuses the insert, and both handlers answer the same refusal as the read would have.
   */
  it('refuses the second holder even when its read raced the first, for linking and adding', async () => {
    const stores = inMemoryIdentityStores();
    const racing = harnessWithStores(TENANT_A, {
      ...stores,
      memberships: { ...stores.memberships, activeForEmployment: () => Promise.resolve([]) },
    });
    const refused = {
      ok: false,
      error: { kind: 'conflict', reason: EMPLOYMENT_HAS_ANOTHER_LOGIN },
    };
    const cfoJob = uuidV7();
    await asTenant(TENANT_A, async () => {
      const cfo = await joinedMemberAs(racing, 'cfo@nour.example', 'platform-cfo');
      const other = await joinedMemberAs(racing, 'omar@nour.example', 'platform-omar');
      assertSucceeded(await linkJob(racing, cfo.membershipId, cfoJob));

      expect(await linkJob(racing, other.membershipId, cfoJob)).toEqual(refused);
      expect(await addLogin(racing, 'platform-omar', cfoJob)).toEqual(refused);
      expect(await addLogin(racing, 'platform-new', cfoJob)).toEqual(refused);
      expect(await jobsOf(racing, other.membershipId)).toEqual([]);
    });
  });
});

describe('who may give an employee login (walkthrough F5)', () => {
  it('needs identity.employee-login.manage, not identity.membership.manage', async () => {
    const administrator = harnessFor(TENANT_A, ['identity.membership.manage']);
    const refused = await asTenant(TENANT_A, () =>
      addLogin(administrator, 'platform-f5', uuidV7()),
    );
    expect(refused).toMatchObject({
      ok: false,
      error: { kind: 'forbidden', permission: 'identity.employee-login.manage' },
    });
    for (const operation of [
      () =>
        send(administrator, {
          commandName: 'identity.withdraw-employee-login',
          membershipId: uuidV7(),
        }),
      () => ask(administrator, { queryName: 'identity.account-membership', platformUserId: 'p' }),
    ]) {
      expect(await asTenant(TENANT_A, operation)).toMatchObject({
        ok: false,
        error: { kind: 'forbidden' },
      });
    }
  });
});

describe('identity.employments-with-login (owner Home, 13 Dec 2026)', () => {
  it('answers which jobs have a login, ids only, and needs identity.membership.read', async () => {
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const withLogin = uuidV7();
      const without = uuidV7();
      assertSucceeded(await addLogin(harness, 'platform-lina', withLogin));
      expect(
        assertSucceeded(
          await ask(harness, {
            queryName: 'identity.employments-with-login',
            employmentIds: [withLogin, without],
          }),
        ),
      ).toEqual({ withLogin: [withLogin] });
    });
    const refused = harnessFor(TENANT_A, ['identity.membership.manage']);
    expect(
      await asTenant(TENANT_A, () =>
        ask(refused, { queryName: 'identity.employments-with-login', employmentIds: [uuidV7()] }),
      ),
    ).toMatchObject({ ok: false, error: { kind: 'forbidden' } });
  });
});
