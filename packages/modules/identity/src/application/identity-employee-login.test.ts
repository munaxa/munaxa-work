import { describe, expect, it } from 'vitest';
import { runInContext, uuidV7 } from '@work/kernel';
import { assertSucceeded } from '@work/testing';

import { EMPLOYEE_LOGIN_IS_CALLER } from './employee-login.use-case.js';
import {
  TENANT_A,
  asTenant,
  ask,
  harnessFor,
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
      ).toEqual({ membershipId: added.membershipId, platformUserId: 'platform-omar' });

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
