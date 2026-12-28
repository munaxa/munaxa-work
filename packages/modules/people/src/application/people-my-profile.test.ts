import { beforeEach, describe, expect, it } from 'vitest';

import { inMemoryPeopleStores } from './in-memory-stores.js';
import type { MyProfileView } from './my-profile.query.js';
import { PeoplePermissions } from './people-permissions.js';
import {
  ALL,
  JUNE,
  MARCH,
  TENANT_A,
  aPerson,
  asTenant,
  ask,
  harnessWithStores,
  send,
  testClock,
  type Harness,
} from './people-test-harness.js';

/**
 * "My profile" in the Munaxa Work app (`GET /me/profile`).
 *
 * Proved through the dispatcher, with whose record it is coming only from the audience port:
 * nothing the app sends can name another person, and what comes back is the narrow, current
 * self-view, never the register's identifiers, notes or sensitive fields.
 */
describe('My profile (self-service)', () => {
  beforeEach(() => {
    testClock.reset();
  });

  const NATIONAL_ID = '1234567890';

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

  const seed = async (
    admin: Harness,
    number: string,
    legalName: Readonly<Record<string, string>> = { en: 'Sara Al-Amri', ar: 'سارة العامري' },
  ): Promise<string> => {
    const personId = await aPerson(admin, number, legalName, { dateOfBirth: '1990-03-14' });

    await send(admin, {
      commandName: 'people.record-identifier',
      personId,
      identifierType: 'national-id',
      value: NATIONAL_ID,
    });
    await send(admin, {
      commandName: 'people.write-note',
      personId,
      categoryCode: 'wellbeing',
      body: 'Requested a quiet workspace.',
    });
    await send(admin, {
      commandName: 'people.record-contact',
      personId,
      channel: 'email',
      purpose: 'personal',
      value: `${number.toLowerCase()}@example.com`,
      effectiveFrom: MARCH,
    });
    await send(admin, {
      commandName: 'people.record-address',
      personId,
      kind: 'residential',
      lines: [{ en: 'Mecca Street 12', ar: 'شارع مكة 12' }],
      city: { en: 'Amman', ar: 'عمّان' },
      countryCode: 'JO',
      effectiveFrom: MARCH,
    });
    await send(admin, {
      commandName: 'people.record-emergency-contact',
      personId,
      name: { en: 'Noura Al-Amri', ar: 'نورة العامري' },
      relationshipCode: 'sister',
      telephone: '+962791234567',
      effectiveFrom: MARCH,
    });
    await send(admin, {
      commandName: 'people.record-history',
      personId,
      kind: 'education',
      organizationName: { en: 'University of Jordan', ar: 'الجامعة الأردنية' },
      title: { en: 'BSc', ar: 'بكالوريوس' },
      fromDate: '2010-09-01',
    });
    await send(admin, {
      commandName: 'people.record-history',
      personId,
      kind: 'certification',
      organizationName: { en: 'PMI', ar: 'معهد إدارة المشاريع' },
      title: { en: 'PMP', ar: 'محترف إدارة مشاريع' },
      fromDate: '2022-01-01',
      expiresOn: '2028-01-01',
    });
    return personId;
  };

  it('a sign-in with no linked person reads linked: false and nothing else', async () => {
    const { as } = setUp();

    await asTenant(TENANT_A, async () => {
      const view = await ask<MyProfileView>(as(undefined), { queryName: 'people.my-profile' });

      expect(view.ok && view.value).toEqual({
        linked: false,
        contacts: [],
        addresses: [],
        emergencyContacts: [],
        education: [],
        experience: [],
        certificates: [],
      });
    });
  });

  it('reads my own name, contacts, address, emergency contact, education and certificates', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      testClock.value = MARCH;
      const mine = await seed(admin, 'P-0001');

      testClock.value = JUNE;
      const view = await ask<MyProfileView>(as(mine), { queryName: 'people.my-profile' });

      expect(view.ok).toBe(true);
      if (!view.ok) return;
      expect(view.value).toMatchObject({
        linked: true,
        personNumber: 'P-0001',
        legalName: { en: 'Sara Al-Amri' },
        contacts: [{ channel: 'email', value: 'p-0001@example.com' }],
        addresses: [{ kind: 'residential', city: { en: 'Amman' }, countryCode: 'JO' }],
        emergencyContacts: [{ relationshipCode: 'sister', telephone: '+962791234567' }],
        education: [{ title: { en: 'BSc' } }],
        certificates: [{ title: { en: 'PMP' }, expiresOn: '2028-01-01' }],
        experience: [],
      });
    });
  });

  it('shows my job from Employment: grade, contract type and joining date (owner, 28 Dec 2026)', async () => {
    const stores = inMemoryPeopleStores();
    const admin = harnessWithStores(TENANT_A, stores, ALL);

    await asTenant(TENANT_A, async () => {
      testClock.value = MARCH;
      const mine = await seed(admin, 'P-0003');
      const job = {
        grade: { en: 'B', ar: 'ب' },
        contractTypeCode: 'indefinite',
        joinedOn: '2021-08-15',
      };
      const withJob = harnessWithStores(TENANT_A, stores, [PeoplePermissions.readOwn], {
        ownPerson: () => Promise.resolve(mine),
        ownJob: () => Promise.resolve(job),
      });
      const failing = harnessWithStores(TENANT_A, stores, [PeoplePermissions.readOwn], {
        ownPerson: () => Promise.resolve(mine),
        ownJob: () => Promise.reject(new Error('Employment is down')),
      });

      const view = await ask<MyProfileView>(withJob, { queryName: 'people.my-profile' });
      const without = await ask<MyProfileView>(failing, { queryName: 'people.my-profile' });

      expect(view.ok && view.value.job).toEqual(job);
      expect(without.ok && without.value.linked).toBe(true);
      expect(without.ok && 'job' in without.value).toBe(false);
    });
  });

  it('never returns an identifier, a note, a sensitive field or an internal id', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      testClock.value = MARCH;
      const mine = await seed(admin, 'P-0001');

      testClock.value = JUNE;
      const view = await ask<MyProfileView>(as(mine), { queryName: 'people.my-profile' });
      const body = JSON.stringify(view.ok && view.value);

      expect(body).not.toContain(NATIONAL_ID);
      expect(body).not.toContain('7890');
      expect(body).not.toContain('quiet workspace');
      expect(body).not.toContain('1990-03-14');
      expect(body).not.toContain(mine);
      expect(body).not.toContain('"version"');
    });
  });

  it('reads only the caller’s own record, whatever the query carries', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      testClock.value = MARCH;
      const mine = await seed(admin, 'P-0001');
      await seed(admin, 'P-0002', { en: 'Huda Haddad', ar: 'هدى حداد' });

      testClock.value = JUNE;
      const view = await ask<MyProfileView>(as(mine), {
        queryName: 'people.my-profile',
        personId: 'someone-else',
      });
      const body = JSON.stringify(view.ok && view.value);

      expect(body).toContain('p-0001@example.com');
      expect(body).not.toContain('p-0002@example.com');
    });
  });

  it('leaves out what has ended or was withdrawn', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      testClock.value = MARCH;
      const mine = await aPerson(admin, 'P-0003');

      const recorded = await send<{ readonly addressId: string }>(admin, {
        commandName: 'people.record-address',
        personId: mine,
        kind: 'residential',
        lines: [{ en: 'Old Street 1', ar: 'الشارع القديم 1' }],
        city: { en: 'Irbid', ar: 'إربد' },
        countryCode: 'JO',
        effectiveFrom: MARCH,
      });

      if (!recorded.ok) throw new Error('unreachable');
      const closed = await send(admin, {
        commandName: 'people.close-address',
        addressId: recorded.value.addressId,
        effectiveTo: new Date('2026-04-01T00:00:00Z'),
        expectedVersion: 1,
      });

      expect(closed.ok).toBe(true);

      testClock.value = JUNE;
      const view = await ask<MyProfileView>(as(mine), { queryName: 'people.my-profile' });

      expect(view.ok && view.value.addresses).toEqual([]);
    });
  });

  it('a person whose record is not there reads linked: false', async () => {
    const { as } = setUp();

    await asTenant(TENANT_A, async () => {
      const view = await ask<MyProfileView>(as('0190a3e1-0000-7000-8000-000000000000'), {
        queryName: 'people.my-profile',
      });

      expect(view.ok && view.value.linked).toBe(false);
    });
  });

  it('needs people.read-own, and the register’s reads do not stand in for it', async () => {
    const { admin, as } = setUp();

    await asTenant(TENANT_A, async () => {
      testClock.value = MARCH;
      const mine = await seed(admin, 'P-0001');
      const withoutOwn = ALL.filter((permission) => permission !== PeoplePermissions.readOwn);
      const view = await ask(as(mine, withoutOwn), { queryName: 'people.my-profile' });

      expect(!view.ok && view.error.kind).toBe('forbidden');
    });
  });
});
