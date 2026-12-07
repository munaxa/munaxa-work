import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';
import { assertSucceeded } from '@work/testing';

import { IdentityPermissions } from './identity-permissions.js';
import type { UserJob } from './user-jobs.query.js';
import {
  TENANT_A,
  TENANT_B,
  asTenant,
  ask,
  harnessFor,
  harnessWithStores,
  joinedMemberAs,
  send,
} from './identity-test-harness.js';

/**
 * Naming who acted (owner ask 6 Dec 2026): the main job of each named person, so a screen can show
 * a name where a module recorded `user:<id>`. People with no membership here are left out.
 */

describe('identity.jobs-for-users', () => {
  it('answers the main job of each member, and nothing for anybody else', async () => {
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const lina = await joinedMemberAs(harness, 'lina@nour.example', 'platform-lina');
      const omar = await joinedMemberAs(harness, 'omar@nour.example', 'platform-omar');
      const job = uuidV7();
      assertSucceeded(
        await send(harness, {
          commandName: 'identity.link-employment',
          membershipId: lina.membershipId,
          employmentId: job,
          isPrimary: true,
        }),
      );
      const stranger = uuidV7();

      const found = assertSucceeded(
        await ask<readonly UserJob[]>(harness, {
          queryName: 'identity.jobs-for-users',
          workforceUserIds: [
            lina.workforceUserId,
            omar.workforceUserId,
            stranger,
            lina.workforceUserId,
          ],
        }),
      );

      expect(found).toEqual([
        {
          workforceUserId: lina.workforceUserId,
          membershipId: lina.membershipId,
          employmentId: job,
        },
        { workforceUserId: omar.workforceUserId, membershipId: omar.membershipId },
      ]);
    });
  });

  it('names a member with no job by their display name (owner ask 7 Dec 2026)', async () => {
    const harness = harnessFor(TENANT_A);
    await asTenant(TENANT_A, async () => {
      const admin = await joinedMemberAs(harness, 'admin@nour.example', 'platform-admin');
      assertSucceeded(
        await send(harness, {
          commandName: 'identity.revise-profile',
          membershipId: admin.membershipId,
          change: { displayName: { en: 'Tamer Admin', ar: 'تامر' } },
          expectedVersion: 0,
        }),
      );

      const found = assertSucceeded(
        await ask<readonly UserJob[]>(harness, {
          queryName: 'identity.jobs-for-users',
          workforceUserIds: [admin.workforceUserId],
        }),
      );

      expect(found).toEqual([
        {
          workforceUserId: admin.workforceUserId,
          membershipId: admin.membershipId,
          displayName: { en: 'Tamer Admin', ar: 'تامر' },
        },
      ]);
    });
  });

  it('says nothing about a member of another company', async () => {
    const first = harnessFor(TENANT_A);
    const second = harnessWithStores(TENANT_B, first.stores);
    const lina = await asTenant(TENANT_A, () =>
      joinedMemberAs(first, 'lina@nour.example', 'platform-lina'),
    );

    const found = await asTenant(TENANT_B, async () =>
      assertSucceeded(
        await ask<readonly UserJob[]>(second, {
          queryName: 'identity.jobs-for-users',
          workforceUserIds: [lina.workforceUserId],
        }),
      ),
    );

    expect(found).toEqual([]);
  });

  it('is refused without the right to read job links', async () => {
    const harness = harnessFor(
      TENANT_A,
      Object.values(IdentityPermissions).filter(
        (permission) => permission !== IdentityPermissions.employmentLinkRead,
      ),
    );
    await asTenant(TENANT_A, async () => {
      const outcome = await ask(harness, {
        queryName: 'identity.jobs-for-users',
        workforceUserIds: [uuidV7()],
      });
      expect(outcome).toMatchObject({ ok: false, error: { kind: 'forbidden' } });
    });
  });
});
