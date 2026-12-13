import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';
import { assertSucceeded } from '@work/testing';

import {
  APPROVAL_COVER_SCOPE,
  midnightIn,
  type ApprovalCoverView,
} from './approval-cover.use-case.js';
import type { DelegationChanged } from './delegation.use-case.js';
import { IdentityPermissions } from './identity-permissions.js';
import {
  TENANT_A,
  TENANT_B,
  asTenant,
  ask,
  harnessFor,
  harnessWithStores,
  joinedMemberAs,
  send,
  testClock,
  type Harness,
} from './identity-test-harness.js';

/**
 * An approver's stand-in (owner ask and decision, 6 Dec 2026): HR names both by their jobs and
 * gives whole days; the cover is a delegation with one agreed scope, listed by job and withdrawn
 * like any delegation.
 */

const memberWithJob = async (harness: Harness, email: string, subject: string) => {
  const member = await joinedMemberAs(harness, email, subject);
  const employmentId = uuidV7();
  assertSucceeded(
    await send(harness, {
      commandName: 'identity.link-employment',
      membershipId: member.membershipId,
      employmentId,
      isPrimary: true,
    }),
  );
  return { ...member, employmentId };
};

const covers = async (harness: Harness): Promise<readonly ApprovalCoverView[]> =>
  assertSucceeded(
    await ask<{ items: readonly ApprovalCoverView[] }>(harness, {
      queryName: 'identity.approval-covers',
    }),
  ).items;

describe('identity.arrange-approval-cover', () => {
  it('makes the stand-in act for the approver for the whole days given', async () => {
    testClock.reset();
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const manager = await memberWithJob(harness, 'rami@nour.example', 'platform-rami');
      const standIn = await memberWithJob(harness, 'dana@nour.example', 'platform-dana');

      assertSucceeded(
        await send<DelegationChanged>(harness, {
          commandName: 'identity.arrange-approval-cover',
          approverEmploymentId: manager.employmentId,
          standInEmploymentId: standIn.employmentId,
          fromDate: '2026-08-05',
          toDate: '2026-08-07',
          reason: 'Annual leave',
        }),
      );

      const listed = await covers(harness);
      expect(listed).toHaveLength(1);
      expect(listed[0]).toMatchObject({
        approverEmploymentId: manager.employmentId,
        standInEmploymentId: standIn.employmentId,
        // Midnight in the company's zone (Asia/Riyadh, UTC+3), not in UTC (review L-1).
        effectiveFrom: new Date('2026-08-04T21:00:00.000Z'),
        effectiveTo: new Date('2026-08-07T21:00:00.000Z'),
        fromDate: '2026-08-05',
        toDate: '2026-08-07',
        reason: 'Annual leave',
      });

      const acting = assertSucceeded(
        await ask<readonly { scope: string; delegatorMembershipId: string }[]>(harness, {
          queryName: 'identity.active-delegations-for',
          delegateMembershipId: standIn.membershipId,
          atInstant: new Date('2026-08-06T09:00:00Z'),
        }),
      );
      expect(acting).toEqual([
        expect.objectContaining({
          scope: APPROVAL_COVER_SCOPE,
          delegatorMembershipId: manager.membershipId,
        }),
      ]);
    });
  });

  it('refuses a job with no login, a stand-in for oneself, and an ended period', async () => {
    testClock.reset();
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const manager = await memberWithJob(harness, 'rami@nour.example', 'platform-rami');
      const base = {
        commandName: 'identity.arrange-approval-cover',
        approverEmploymentId: manager.employmentId,
        fromDate: '2026-08-05',
        toDate: '2026-08-06',
        reason: 'Away',
      };

      expect((await send(harness, { ...base, standInEmploymentId: uuidV7() })).ok).toBe(false);
      expect((await send(harness, { ...base, standInEmploymentId: manager.employmentId })).ok).toBe(
        false,
      );
      expect(
        (
          await send(harness, {
            ...base,
            standInEmploymentId: manager.employmentId,
            fromDate: '2026-08-01',
            toDate: '2026-08-02',
          })
        ).ok,
      ).toBe(false);
      expect(
        (await send(harness, { ...base, standInEmploymentId: uuidV7(), fromDate: '2026-8-5' })).ok,
      ).toBe(false);
      expect(await covers(harness)).toEqual([]);
    });
  });

  it('never reaches a job of another company', async () => {
    testClock.reset();
    const first = harnessFor(TENANT_A);
    const second = harnessWithStores(TENANT_B, first.stores);
    const [manager, standIn] = await asTenant(TENANT_A, async () => [
      await memberWithJob(first, 'rami@nour.example', 'platform-rami'),
      await memberWithJob(first, 'dana@nour.example', 'platform-dana'),
    ]);

    await asTenant(TENANT_B, async () => {
      const outcome = await send(second, {
        commandName: 'identity.arrange-approval-cover',
        approverEmploymentId: manager?.employmentId,
        standInEmploymentId: standIn?.employmentId,
        fromDate: '2026-08-05',
        toDate: '2026-08-06',
        reason: 'Away',
      });
      expect(outcome.ok).toBe(false);
      expect(await covers(second)).toEqual([]);
    });
  });

  it('is HR’s or the admin’s to arrange, through approval-cover.manage', async () => {
    const harness = harnessFor(
      TENANT_A,
      Object.values(IdentityPermissions).filter(
        (permission) => permission !== IdentityPermissions.approvalCoverManage,
      ),
    );
    await asTenant(TENANT_A, async () => {
      const outcome = await send(harness, {
        commandName: 'identity.arrange-approval-cover',
        approverEmploymentId: uuidV7(),
        standInEmploymentId: uuidV7(),
        fromDate: '2026-08-05',
        toDate: '2026-08-06',
        reason: 'Away',
      });
      expect(outcome.ok ? undefined : outcome.error.kind).toBe('forbidden');
    });
  });

  it('withdraws a stand-in, and no other kind of cover', async () => {
    testClock.reset();
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const manager = await memberWithJob(harness, 'rami@nour.example', 'platform-rami');
      const standIn = await memberWithJob(harness, 'dana@nour.example', 'platform-dana');
      const other = assertSucceeded(
        await send<DelegationChanged>(harness, {
          commandName: 'identity.create-delegation',
          delegatorMembershipId: manager.membershipId,
          delegateMembershipId: standIn.membershipId,
          scope: 'workflow.decide',
          effectiveFrom: new Date('2026-08-05T00:00:00Z'),
          effectiveTo: new Date('2026-08-09T00:00:00Z'),
          reason: 'Other',
        }),
      );
      assertSucceeded(
        await send(harness, {
          commandName: 'identity.arrange-approval-cover',
          approverEmploymentId: manager.employmentId,
          standInEmploymentId: standIn.employmentId,
          fromDate: '2026-08-05',
          toDate: '2026-08-07',
          reason: 'Annual leave',
        }),
      );
      const [cover] = await covers(harness);

      const refused = await send(harness, {
        commandName: 'identity.withdraw-approval-cover',
        delegationId: other.delegationId,
        reason: 'No',
        expectedVersion: 0,
      });
      expect(refused.ok ? undefined : refused.error.kind).toBe('not_found');

      assertSucceeded(
        await send(harness, {
          commandName: 'identity.withdraw-approval-cover',
          delegationId: cover?.delegationId,
          reason: 'Back early',
          expectedVersion: cover?.version,
        }),
      );
      expect(await covers(harness)).toEqual([]);
    });
  });

  it('refuses a job that is not the person’s main job (review L-2)', async () => {
    testClock.reset();
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const manager = await memberWithJob(harness, 'rami@nour.example', 'platform-rami');
      const standIn = await memberWithJob(harness, 'dana@nour.example', 'platform-dana');
      const second = uuidV7();
      assertSucceeded(
        await send(harness, {
          commandName: 'identity.link-employment',
          membershipId: manager.membershipId,
          employmentId: second,
          isPrimary: false,
        }),
      );

      const outcome = await send(harness, {
        commandName: 'identity.arrange-approval-cover',
        approverEmploymentId: second,
        standInEmploymentId: standIn.employmentId,
        fromDate: '2026-08-05',
        toDate: '2026-08-06',
        reason: 'Away',
      });
      expect(outcome.ok).toBe(false);
      expect(await covers(harness)).toEqual([]);
    });
  });
});

describe('identity.approval-cover-candidates', () => {
  it('names only the main jobs of a login, of the jobs asked about', async () => {
    testClock.reset();
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const manager = await memberWithJob(harness, 'rami@nour.example', 'platform-rami');
      const second = uuidV7();
      assertSucceeded(
        await send(harness, {
          commandName: 'identity.link-employment',
          membershipId: manager.membershipId,
          employmentId: second,
          isPrimary: false,
        }),
      );
      const noLogin = uuidV7();

      const answer = assertSucceeded(
        await ask<{ employmentIds: readonly string[] }>(harness, {
          queryName: 'identity.approval-cover-candidates',
          employmentIds: [noLogin, manager.employmentId, second],
        }),
      );
      expect(answer.employmentIds).toEqual([manager.employmentId]);
    });
  });
});

describe('midnightIn', () => {
  it('is the start of the day in the company zone', () => {
    expect(midnightIn('2026-12-07', 'Asia/Amman').toISOString()).toBe('2026-12-06T21:00:00.000Z');
    expect(midnightIn('2026-12-07', 'UTC').toISOString()).toBe('2026-12-07T00:00:00.000Z');
    expect(midnightIn('2026-07-01', 'Europe/Berlin').toISOString()).toBe(
      '2026-06-30T22:00:00.000Z',
    );
    expect(midnightIn('2026-12-07', 'Not/AZone').toISOString()).toBe('2026-12-07T00:00:00.000Z');
  });
});

describe('identity.approval-cover-for-job', () => {
  const arrange = async (harness: Harness) => {
    const manager = await memberWithJob(harness, 'rami@nour.example', 'platform-rami');
    const standIn = await memberWithJob(harness, 'dana@nour.example', 'platform-dana');
    assertSucceeded(
      await send<DelegationChanged>(harness, {
        commandName: 'identity.arrange-approval-cover',
        approverEmploymentId: manager.employmentId,
        standInEmploymentId: standIn.employmentId,
        fromDate: '2026-08-05',
        toDate: '2026-08-07',
        reason: 'Annual leave',
      }),
    );
    return { manager, standIn };
  };

  it('names the stand-in of one approver while the cover lasts, and nobody outside it', async () => {
    testClock.reset();
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const { manager, standIn } = await arrange(harness);
      const at = (instant: string) =>
        ask<{ standInEmploymentId?: string; effectiveTo?: Date }>(harness, {
          queryName: 'identity.approval-cover-for-job',
          approverEmploymentId: manager.employmentId,
          atInstant: new Date(instant),
        });

      expect(assertSucceeded(await at('2026-08-06T09:00:00Z'))).toEqual({
        standInEmploymentId: standIn.employmentId,
        effectiveTo: new Date('2026-08-07T21:00:00.000Z'),
      });
      expect(assertSucceeded(await at('2026-08-08T09:00:00Z'))).toEqual({});
      const other = await ask(harness, {
        queryName: 'identity.approval-cover-for-job',
        approverEmploymentId: standIn.employmentId,
        atInstant: new Date('2026-08-06T09:00:00Z'),
      });
      expect(assertSucceeded(other)).toEqual({});
    });
  });

  it('is refused without the delegation read', async () => {
    testClock.reset();
    const harness = harnessFor(
      TENANT_A,
      Object.values(IdentityPermissions).filter(
        (permission) => permission !== IdentityPermissions.delegationRead,
      ),
    );
    await asTenant(TENANT_A, async () => {
      const refused = await ask(harness, {
        queryName: 'identity.approval-cover-for-job',
        approverEmploymentId: uuidV7(),
        atInstant: new Date('2026-08-06T09:00:00Z'),
      });
      expect(refused.ok).toBe(false);
    });
  });
});
