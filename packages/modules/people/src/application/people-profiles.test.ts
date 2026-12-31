import { beforeEach, describe, expect, it } from 'vitest';

import type { PersonProfileView } from '../contracts/views.js';

import { PeoplePermissions } from './people-permissions.js';
import {
  ALL,
  TENANT_A,
  aPerson,
  asTenant,
  ask,
  harnessFor,
  harnessWithStores,
  send,
  testClock,
  type Harness,
} from './people-test-harness.js';

/**
 * Several files in one read (owner test 31 Dec 2026, "admin.tamer is slow"): the same file as the
 * single read, by the same rules, except that an identifier's value is never shown and so a list
 * screen never records a disclosure.
 */

const NATIONAL_ID = '1234567890';

const seed = async (harness: Harness, number: string, en: string): Promise<string> => {
  const personId = await aPerson(harness, number, { en, ar: en }, { dateOfBirth: '1990-03-14' });
  await send(harness, {
    commandName: 'people.record-identifier',
    personId,
    identifierType: 'national-id',
    value: NATIONAL_ID,
  });
  return personId;
};

const files = async (
  harness: Harness,
  personIds: readonly string[],
): Promise<readonly PersonProfileView[]> => {
  const read = await ask<readonly PersonProfileView[]>(harness, {
    queryName: 'people.read-profiles',
    personIds,
  });
  if (!read.ok) throw new Error(`could not read: ${read.error.kind}`);
  return read.value;
};

describe('people.read-profiles', () => {
  let harness: Harness;

  beforeEach(() => {
    testClock.reset();
    harness = harnessFor(TENANT_A, ALL);
  });

  it('answers each person once, as the single read does, leaving out people not found', async () => {
    await asTenant(TENANT_A, async () => {
      const sara = await seed(harness, 'P-0001', 'Sara');
      const omar = await seed(harness, 'P-0002', 'Omar');
      const read = await files(harness, [sara, omar, sara, '01a29dc6-0000-7000-8000-000000000000']);
      const single = await ask<PersonProfileView>(harness, {
        queryName: 'people.read-profile',
        personId: sara,
      });

      expect(read.map((file) => file.person.personId).sort()).toEqual([sara, omar].sort());
      expect(read.find((file) => file.person.personId === sara)?.person.dateOfBirth).toBe(
        single.ok ? single.value.person.dateOfBirth : 'missing',
      );
    });
  });

  it('never shows an identifier value, and so records no disclosure', async () => {
    await asTenant(TENANT_A, async () => {
      const sara = await seed(harness, 'P-0001', 'Sara');
      const [file] = await files(harness, [sara]);
      const identifier = file?.identifiers?.[0];

      expect(identifier?.maskedValue).toBe('••••7890');
      expect(identifier === undefined ? true : 'value' in identifier).toBe(false);
      expect(JSON.stringify(file)).not.toContain(NATIONAL_ID);
      expect(harness.disclosures.recorded).toHaveLength(0);
    });
  });

  it('leaves out and names the sections the caller may not read', async () => {
    await asTenant(TENANT_A, async () => {
      const sara = await seed(harness, 'P-0001', 'Sara');
      const restricted = harnessWithStores(
        TENANT_A,
        harness.stores,
        ALL.filter((permission) => permission !== PeoplePermissions.identifierRead),
      );
      const [file] = await files(restricted, [sara]);

      expect(file?.identifiers).toBeUndefined();
      expect(file?.withheld).toContain('identifiers');
    });
  });

  it('refuses a caller without the person read, and more than a hundred people', async () => {
    await asTenant(TENANT_A, async () => {
      const sara = await seed(harness, 'P-0001', 'Sara');
      const outsider = harnessWithStores(TENANT_A, harness.stores, []);
      const refused = await ask(outsider, { queryName: 'people.read-profiles', personIds: [sara] });
      const tooMany = await ask(harness, {
        queryName: 'people.read-profiles',
        personIds: Array.from(
          { length: 101 },
          (_, index) => `01a29dc6-0000-7000-8000-${String(index).padStart(12, '0')}`,
        ),
      });

      expect(refused.ok).toBe(false);
      expect(tooMany.ok).toBe(false);
    });
  });
});
