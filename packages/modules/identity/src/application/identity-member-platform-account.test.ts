import type { HandlerFailure, Result } from '@work/kernel';
import { assertFailedWith, assertSucceeded } from '@work/testing';
import { describe, expect, it } from 'vitest';

import type { MemberPlatformAccountView } from '../contracts/views.js';

import {
  ALL,
  TENANT_A,
  TENANT_B,
  asTenant,
  ask,
  harnessFor,
  harnessWithStores,
  joinedMemberAs,
  send,
  type Harness,
} from './identity-test-harness.js';
import { IdentityPermissions } from './identity-permissions.js';

/**
 * `identity.member-platform-account` — the Platform account behind one membership of this tenant,
 * which is what binds a Work role change to the tenant before Identity is asked (ADR-0081).
 */

const accountOf = (
  harness: Harness,
  membershipId: string,
): Promise<Result<MemberPlatformAccountView, HandlerFailure>> =>
  ask<MemberPlatformAccountView>(harness, {
    queryName: 'identity.member-platform-account',
    membershipId,
  });

const NOBODY = '01930000-0000-7000-8000-0000000000ff';

describe('the Platform account behind a membership', () => {
  it('is answered for a membership of this tenant, and nothing else is', async () => {
    const harness = harnessFor(TENANT_A);

    await asTenant(TENANT_A, async () => {
      const member = await joinedMemberAs(harness, 'lina@example.com', 'platform-lina');

      expect(assertSucceeded(await accountOf(harness, member.membershipId))).toStrictEqual({
        membershipId: member.membershipId,
        platformUserId: 'platform-lina',
        active: true,
      });
    });
  });

  /** Review L-4: the API gives a role only to a membership that may act, so it must be told. */
  it.each(['suspend', 'end'] as const)(
    'says a membership may not act once it is %sed',
    async (transition) => {
      const harness = harnessFor(TENANT_A);

      await asTenant(TENANT_A, async () => {
        const member = await joinedMemberAs(harness, 'lina@example.com', 'platform-lina');
        assertSucceeded(
          await send(harness, {
            commandName: 'identity.change-membership',
            membershipId: member.membershipId,
            transition,
            expectedVersion: 1,
            reason: 'For the test',
          }),
        );

        expect(assertSucceeded(await accountOf(harness, member.membershipId)).active).toBe(false);
      });
    },
  );

  it("answers another tenant's membership exactly as one that names nobody", async () => {
    const harness = harnessFor(TENANT_A);
    const member = await asTenant(TENANT_A, () =>
      joinedMemberAs(harness, 'lina@example.com', 'platform-lina'),
    );
    const neighbour = harnessWithStores(TENANT_B, harness.stores);

    await asTenant(TENANT_B, async () => {
      assertFailedWith(await accountOf(neighbour, member.membershipId), 'not_found');
      assertFailedWith(await accountOf(neighbour, NOBODY), 'not_found');
    });
  });

  it.each(ALL.filter((permission) => permission !== IdentityPermissions.membershipManage))(
    'is not opened by %s alone',
    async (permission) => {
      const harness = harnessFor(TENANT_A, [permission]);

      await asTenant(TENANT_A, async () => {
        assertFailedWith(await accountOf(harness, NOBODY), 'forbidden');
      });
    },
  );
});
