import { beforeEach, describe, expect, it } from 'vitest';

import type { PersonView } from '../contracts/views.js';

import type { PersonPhotoFile, PersonPhotoUploaded } from './photo.use-case.js';
import {
  ALL,
  TENANT_A,
  TENANT_B,
  aPerson,
  asTenant,
  ask,
  harnessFor,
  harnessWithStores,
  send,
  testClock,
  type Harness,
} from './people-test-harness.js';

/** A person's profile picture (3 Dec 2026), through the real pipeline. */

const JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 1, 2, 0xff, 0xda, 0x00, 0x02, 3, 4, 0xff, 0xd9,
]);
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42,
  0x60, 0x82,
]);

const upload = (harness: Harness, personId: string, mediaType: string, content: Uint8Array) =>
  send<PersonPhotoUploaded>(harness, {
    commandName: 'people.upload-person-photo',
    personId,
    mediaType,
    content,
  });

const photoOf = (harness: Harness, personId: string) =>
  ask<PersonPhotoFile>(harness, { queryName: 'people.read-person-photo', personId });

describe('a profile picture', () => {
  let harness: Harness;

  beforeEach(() => {
    testClock.reset();
    harness = harnessFor(TENANT_A, ALL);
  });

  it('is stored, named on the person, and read back as the same image', async () => {
    await asTenant(TENANT_A, async () => {
      const personId = await aPerson(harness, 'P-0001');

      const uploaded = await upload(harness, personId, 'image/jpeg', JPEG);
      expect(uploaded.ok).toBe(true);

      const person = await ask<PersonView>(harness, { queryName: 'people.read-person', personId });
      expect(person.ok && person.value.photoDocumentId).toMatch(/^people-photo\./);

      const photo = await photoOf(harness, personId);
      expect(photo.ok && photo.value.mediaType).toBe('image/jpeg');
      expect(photo.ok && [...photo.value.content]).toEqual([...JPEG]);
    });
  });

  it('replaces the earlier picture', async () => {
    await asTenant(TENANT_A, async () => {
      const personId = await aPerson(harness, 'P-0001');
      await upload(harness, personId, 'image/jpeg', JPEG);
      await upload(harness, personId, 'image/png', PNG);

      const photo = await photoOf(harness, personId);
      expect(photo.ok && photo.value.mediaType).toBe('image/png');
    });
  });

  it('refuses something that is not a JPEG or PNG, and stores nothing', async () => {
    await asTenant(TENANT_A, async () => {
      const personId = await aPerson(harness, 'P-0001');

      const refused = await upload(harness, personId, 'image/png', JPEG);
      expect(refused.ok).toBe(false);
      expect((await photoOf(harness, personId)).ok).toBe(false);
    });
  });

  it('needs people.person.manage to upload and people.person.read to see', async () => {
    const personId = await asTenant(TENANT_A, async () => aPerson(harness, 'P-0001'));
    await asTenant(TENANT_A, async () => upload(harness, personId, 'image/jpeg', JPEG));

    const reader = harnessWithStores(TENANT_A, harness.stores, ['people.person.read']);
    await asTenant(TENANT_A, async () => {
      const refused = await upload(reader, personId, 'image/jpeg', JPEG);
      expect(refused.ok ? 'stored' : refused.error.kind).toBe('forbidden');
    });

    const nobody = harnessWithStores(TENANT_A, harness.stores, []);
    await asTenant(TENANT_A, async () => {
      expect((await photoOf(nobody, personId)).ok).toBe(false);
    });
  });

  it('is never read from another tenant', async () => {
    const personId = await asTenant(TENANT_A, async () => aPerson(harness, 'P-0001'));
    await asTenant(TENANT_A, async () => upload(harness, personId, 'image/jpeg', JPEG));

    const other = harnessWithStores(TENANT_B, harness.stores);
    await asTenant(TENANT_B, async () => {
      expect((await photoOf(other, personId)).ok).toBe(false);
    });
  });

  it('is deleted, bytes and all, when the photograph is removed (review M-1)', async () => {
    await asTenant(TENANT_A, async () => {
      const personId = await aPerson(harness, 'P-0001');
      await upload(harness, personId, 'image/jpeg', JPEG);
      const before = await ask<PersonView>(harness, { queryName: 'people.read-person', personId });
      const reference = before.ok ? before.value.photoDocumentId : undefined;
      const photoId = reference?.slice('people-photo.'.length) ?? '';

      const removed = await send(harness, {
        commandName: 'people.set-person-photo',
        personId,
        expectedVersion: before.ok ? before.value.version : -1,
      });
      expect(removed.ok).toBe(true);
      expect((await photoOf(harness, personId)).ok).toBe(false);
      // Not merely unnamed: the store no longer holds it, so naming it again shows nothing.
      expect(
        await harness.stores.photos.content(undefined as never, personId, photoId),
      ).toBeUndefined();
    });
  });

  it('is never named by hand, only by an upload (review L-5)', async () => {
    await asTenant(TENANT_A, async () => {
      const personId = await aPerson(harness, 'P-0001');
      const person = await ask<PersonView>(harness, { queryName: 'people.read-person', personId });

      const named = await send(harness, {
        commandName: 'people.set-person-photo',
        personId,
        documentId: 'people-photo.01900000-0000-7000-8000-000000000001',
        expectedVersion: person.ok ? person.value.version : -1,
      });
      expect(named.ok ? 'named' : named.error.kind).toBe('rejected');
    });
  });
});
