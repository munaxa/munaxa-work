import { runInContext, uuidV7 } from '@work/kernel';
import { assertFailedWith, assertSucceeded } from '@work/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  TENANT_A,
  asTenant,
  harnessFor,
  joinedMember,
  send,
  testClock,
} from './identity-test-harness.js';

beforeEach(() => {
  testClock.reset();
});

/** "Remove from company" for an outside person (owner, 16 Dec 2026): the membership's half. */

describe('removing an outside person', () => {
  const remove = (
    harness: ReturnType<typeof harnessFor>,
    membershipId: string,
    reason = 'Test account',
  ) =>
    send<{ status: string }>(harness, {
      commandName: 'identity.remove-outside-member',
      membershipId,
      reason,
    });

  it('ends the membership once, with the reason; a second removal is refused', async () => {
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const member = await joinedMember(harness);
      expect(assertSucceeded(await remove(harness, member.membershipId)).status).toBe('ended');
      assertFailedWith(await remove(harness, member.membershipId), 'rejected');
    });
  });

  it('needs a reason', async () => {
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const member = await joinedMember(harness);
      assertFailedWith(await remove(harness, member.membershipId, '   '), 'validation');
    });
  });

  it('refuses somebody with a job: they leave through their employment', async () => {
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const member = await joinedMember(harness);
      assertSucceeded(
        await send(harness, {
          commandName: 'identity.link-employment',
          membershipId: member.membershipId,
          employmentId: uuidV7(),
          isPrimary: true,
        }),
      );
      assertFailedWith(await remove(harness, member.membershipId), 'rejected');
    });
  });

  it('refuses one’s own membership', async () => {
    const harness = harnessFor(TENANT_A);
    const member = await asTenant(TENANT_A, () => joinedMember(harness));
    const refused = await runInContext(
      {
        tenantId: TENANT_A,
        correlationId: uuidV7(),
        actor: 'user:sara',
        membershipId: member.membershipId,
      },
      () => remove(harness, member.membershipId),
    );
    assertFailedWith(refused, 'rejected');
  });

  it('is not found in another tenant', async () => {
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      assertFailedWith(await remove(harness, uuidV7()), 'not_found');
    });
  });
});
