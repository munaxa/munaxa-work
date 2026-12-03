import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import {
  CONNECTION,
  TENANT_A,
  TENANT_B,
  openPeopleFixture,
  requireDatabaseInCi,
  type PeopleFixture,
} from './people-database.fixture.js';

/**
 * Profile pictures against a real PostgreSQL (3 Dec 2026): one per person, replaced in place, and
 * never readable from another tenant or by a reference that is not the current one.
 */

requireDatabaseInCi('People photo tests');

const describeWithDatabase = CONNECTION === undefined ? describe.skip : describe;

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4]);

describeWithDatabase('person photos', () => {
  let fixture: PeopleFixture;

  beforeAll(async () => {
    fixture = await openPeopleFixture('work_people_photo_test');
  });

  afterAll(async () => {
    await fixture.close();
  });

  beforeEach(async () => {
    await fixture.truncate();
  });

  const store = (
    tenantId: string,
    personId: string,
    id: string,
    mediaType: 'image/jpeg' | 'image/png',
    content: Uint8Array,
  ): Promise<void> =>
    fixture.asTenant(tenantId, (transaction) =>
      fixture.stores.photos.replace(
        transaction,
        {
          id,
          tenantId,
          personId,
          mediaType,
          sizeBytes: content.byteLength,
          sha256: 'a'.repeat(64),
        },
        content,
      ),
    );

  it('keeps one picture per person, and only the current one can be read', async () => {
    const personId = await fixture.seedPerson(TENANT_A, 'P-0001');
    const first = uuidV7();
    const second = uuidV7();

    await store(TENANT_A, personId, first, 'image/jpeg', JPEG);
    await store(TENANT_A, personId, second, 'image/png', PNG);

    const current = await fixture.asTenant(TENANT_A, (transaction) =>
      fixture.stores.photos.content(transaction, personId, second),
    );
    const replaced = await fixture.asTenant(TENANT_A, (transaction) =>
      fixture.stores.photos.content(transaction, personId, first),
    );
    const rows = await fixture.admin.query('select count(*)::int as n from person_photo');

    expect(current?.mediaType).toBe('image/png');
    expect([...(current?.content ?? [])]).toEqual([...PNG]);
    expect(replaced).toBeUndefined();
    expect(rows.rows[0]).toEqual({ n: 1 });
  });

  it('is invisible from another tenant', async () => {
    const personId = await fixture.seedPerson(TENANT_A, 'P-0001');
    const id = uuidV7();
    await store(TENANT_A, personId, id, 'image/jpeg', JPEG);

    const other = await fixture.asTenant(TENANT_B, (transaction) =>
      fixture.stores.photos.content(transaction, personId, id),
    );
    expect(other).toBeUndefined();
  });

  it('refuses a picture that is not a JPEG or PNG at the database too', async () => {
    const personId = await fixture.seedPerson(TENANT_A, 'P-0001');
    await expect(
      fixture.asTenant(TENANT_A, (transaction) =>
        fixture.stores.photos.replace(
          transaction,
          {
            id: uuidV7(),
            tenantId: TENANT_A,
            personId,
            mediaType: 'image/gif' as 'image/png',
            sizeBytes: 3,
            sha256: 'a'.repeat(64),
          },
          new Uint8Array([1, 2, 3]),
        ),
      ),
    ).rejects.toThrow();
  });
});
