import { beforeEach, describe, expect, it } from 'vitest';

import type { PersonView } from '../contracts/views.js';

import {
  ALL,
  TENANT_A,
  aPerson,
  asTenant,
  ask,
  harnessFor,
  testClock,
  type Harness,
} from './people-test-harness.js';

/**
 * Several people in one read, for a list that names a page of people (owner test 29 Dec 2026:
 * Employment asked for each name in turn, and every list of employees took about a second).
 */
describe('reading several people at once', () => {
  let harness: Harness;

  beforeEach(() => {
    testClock.reset();
    harness = harnessFor(TENANT_A, ALL);
  });

  it('answers each person found, as reading them one by one does', async () => {
    await asTenant(TENANT_A, async () => {
      const sara = await aPerson(harness, 'P-0001', { en: 'Sara Al-Amri', ar: 'سارة العامري' });
      const omar = await aPerson(harness, 'P-0002', { en: 'Omar Haddad', ar: 'عمر حداد' });
      const single = await ask<PersonView>(harness, {
        queryName: 'people.read-person',
        personId: omar,
      });
      const many = await ask<readonly PersonView[]>(harness, {
        queryName: 'people.read-people',
        personIds: [sara, omar, sara, '01a246f4-0000-7000-8000-000000000000'],
      });

      expect(many.ok).toBe(true);
      if (!many.ok || !single.ok) return;
      expect(many.value.map((person) => person.personId).sort()).toEqual([sara, omar].sort());
      expect(many.value.find((person) => person.personId === omar)).toEqual(single.value);
    });
  });

  it('answers nothing for no people, and refuses more than a page', async () => {
    await asTenant(TENANT_A, async () => {
      const none = await ask<readonly PersonView[]>(harness, {
        queryName: 'people.read-people',
        personIds: [],
      });
      const tooMany = await ask<readonly PersonView[]>(harness, {
        queryName: 'people.read-people',
        personIds: Array.from(
          { length: 101 },
          (_, index) => `01a246f4-0000-7000-8000-${String(index).padStart(12, '0')}`,
        ),
      });

      expect(none.ok && none.value).toEqual([]);
      expect(tooMany.ok).toBe(false);
    });
  });
});
