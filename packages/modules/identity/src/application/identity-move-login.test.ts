import { beforeEach, describe, expect, it } from 'vitest';
import { assertSucceeded } from '@work/testing';

import type { TenantMembershipView } from '../contracts/views.js';
import {
  TENANT_A,
  asTenant,
  ask,
  harnessFor,
  send,
  testClock,
  type Harness,
} from './identity-test-harness.js';

/**
 * Rehire (owner pick 10 Dec 2026): the login of somebody who left moves to their new job, in one
 * transaction, with the same guards as linking a job.
 */

const OLD_JOB = '01930000-0000-7000-8000-0000000000a1';
const NEW_JOB = '01930000-0000-7000-8000-0000000000a2';

beforeEach(() => {
  testClock.reset();
});

const holdersOf = (harness: Harness, employmentId: string) =>
  asTenant(TENANT_A, async () =>
    assertSucceeded(
      await ask<readonly TenantMembershipView[]>(harness, {
        queryName: 'identity.active-memberships-for-employment',
        employmentId,
      }),
    ).map((membership) => membership.id),
  );

const memberHolding = (harness: Harness, employmentId: string, platformUserId: string) =>
  asTenant(TENANT_A, async () => {
    const admitted = assertSucceeded(
      await send<{ membershipId: string }>(harness, {
        commandName: 'identity.admit-member',
        platformUserId,
      }),
    );
    assertSucceeded(
      await send(harness, {
        commandName: 'identity.link-employment',
        membershipId: admitted.membershipId,
        employmentId,
        isPrimary: true,
      }),
    );
    return admitted.membershipId;
  });

const move = (harness: Harness, fromEmploymentId: string, toEmploymentId: string) =>
  asTenant(TENANT_A, async () =>
    send<{ membershipId: string; membershipStatus: string }>(harness, {
      commandName: 'identity.move-login-to-job',
      fromEmploymentId,
      toEmploymentId,
    }),
  );

describe('moving a login to a new job (rehire)', () => {
  it('detaches the old job and makes the new one the main job of the same member', async () => {
    const harness = harnessFor(TENANT_A);
    const member = await memberHolding(harness, OLD_JOB, 'platform-reem');

    const moved = assertSucceeded(await move(harness, OLD_JOB, NEW_JOB));

    expect(moved).toMatchObject({ membershipId: member, membershipStatus: 'active' });
    expect(await holdersOf(harness, NEW_JOB)).toEqual([member]);
    expect(await holdersOf(harness, OLD_JOB)).toEqual([]);
  });

  it('never moves onto a job another member holds', async () => {
    const harness = harnessFor(TENANT_A);
    await memberHolding(harness, OLD_JOB, 'platform-reem');
    await memberHolding(harness, NEW_JOB, 'platform-omar');

    const refused = await move(harness, OLD_JOB, NEW_JOB);

    expect(refused.ok).toBe(false);
    expect(!refused.ok && 'reason' in refused.error && refused.error.reason).toBe(
      'identity.employment_has_another_login',
    );
  });

  it('is not found when the old job has no login', async () => {
    const harness = harnessFor(TENANT_A);

    const refused = await move(harness, OLD_JOB, NEW_JOB);

    expect(!refused.ok && refused.error.kind).toBe('not_found');
  });

  it('refuses the same job twice, and needs the employment-link permission', async () => {
    const harness = harnessFor(TENANT_A);
    await memberHolding(harness, OLD_JOB, 'platform-reem');

    expect((await move(harness, OLD_JOB, OLD_JOB)).ok).toBe(false);

    const reader = harnessFor(TENANT_A, ['identity.membership.read']);
    const forbidden = await move(reader, OLD_JOB, NEW_JOB);
    expect(!forbidden.ok && forbidden.error.kind).toBe('forbidden');
  });
});
