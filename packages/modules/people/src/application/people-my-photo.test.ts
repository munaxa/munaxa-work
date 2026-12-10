import { beforeEach, describe, expect, it } from 'vitest';

import { inMemoryPeopleStores } from './in-memory-stores.js';
import type { MyProfileView } from './my-profile.query.js';
import { PeoplePermissions } from './people-permissions.js';
import type { PersonPhotoFile } from './photo.use-case.js';
import {
  ALL,
  TENANT_A,
  aPerson,
  asTenant,
  ask,
  harnessWithStores,
  send,
  testClock,
} from './people-test-harness.js';

/**
 * My own photo in the Work app (`GET /me/profile/photo`, owner pick 10 Dec 2026).
 *
 * Whose photo it is comes only from the audience port: nothing the app sends names a person.
 */
const JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 1, 2, 0xff, 0xda, 0x00, 0x02, 3, 4, 0xff, 0xd9,
]);

describe('My photo (self-service)', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const setUp = () => {
    const stores = inMemoryPeopleStores();
    const admin = harnessWithStores(TENANT_A, stores, ALL);
    const as = (
      personId: string | undefined,
      granted: readonly string[] = [PeoplePermissions.readOwn],
    ) =>
      harnessWithStores(TENANT_A, stores, granted, { ownPerson: () => Promise.resolve(personId) });
    return { admin, as };
  };

  const myPhoto = (harness: ReturnType<ReturnType<typeof setUp>['as']>) =>
    ask<PersonPhotoFile>(harness, { queryName: 'people.my-photo' });

  it('reads back the photo HR added, and the profile says there is one', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      const mine = await aPerson(admin, 'P-0001');
      await send(admin, {
        commandName: 'people.upload-person-photo',
        personId: mine,
        mediaType: 'image/jpeg',
        content: JPEG,
      });

      const photo = await myPhoto(as(mine));
      expect(photo.ok && photo.value.mediaType).toBe('image/jpeg');
      expect(photo.ok && [...photo.value.content]).toEqual([...JPEG]);

      const profile = await ask<MyProfileView>(as(mine), { queryName: 'people.my-profile' });
      expect(profile.ok && profile.value.hasPhoto).toBe(true);
    });
  });

  it('is not found when there is no photo, and the profile says so', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      const mine = await aPerson(admin, 'P-0001');

      expect((await myPhoto(as(mine))).ok).toBe(false);
      const profile = await ask<MyProfileView>(as(mine), { queryName: 'people.my-profile' });
      expect(profile.ok && profile.value.hasPhoto).toBe(false);
    });
  });

  it('is never a colleague photo, and nothing without a link or without read-own', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      const mine = await aPerson(admin, 'P-0001');
      const colleague = await aPerson(admin, 'P-0002');
      await send(admin, {
        commandName: 'people.upload-person-photo',
        personId: colleague,
        mediaType: 'image/jpeg',
        content: JPEG,
      });

      expect((await myPhoto(as(mine))).ok).toBe(false);
      expect((await myPhoto(as(undefined))).ok).toBe(false);
      expect((await myPhoto(as(colleague, []))).ok).toBe(false);
    });
  });
});
