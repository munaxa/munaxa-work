import { runInContext, uuidV7 } from '@work/kernel';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  CONNECTION,
  TENANT_A,
  TENANT_B,
  openIdentityFixture,
  requireDatabaseInCi,
  type IdentityFixture,
} from './identity-database.fixture.js';
import { PostgresNotificationAddressBook } from './notification-address-book.js';

/**
 * H-6: the address a notification goes to, against the real schema and row-level security.
 */

requireDatabaseInCi('Workforce Identity notification address tests');

const describeWithDatabase = CONNECTION === undefined ? describe.skip : describe;

describeWithDatabase('PostgresNotificationAddressBook', () => {
  let fixture: IdentityFixture;
  let book: PostgresNotificationAddressBook;

  beforeAll(async () => {
    fixture = await openIdentityFixture('work_address_book_test');
    book = new PostgresNotificationAddressBook(fixture.unitOfWork);
  });

  afterAll(async () => {
    await fixture.close();
  });

  beforeEach(async () => {
    await fixture.truncate();
  });

  const inTenant = <T>(tenantId: string, work: () => Promise<T>): Promise<T> =>
    runInContext({ tenantId, correlationId: uuidV7(), actor: 'system:test' }, work);

  const profile = async (
    tenantId: string,
    membershipId: string,
    businessEmail?: string,
  ): Promise<void> => {
    await fixture.admin.query(
      `insert into business_profile
         (id, tenant_id, membership_id, display_name, business_email,
          created_at, created_by, updated_at, updated_by, version)
       values ($1, $2, $3, $4, $5, now(), 'test', now(), 'test', 1)`,
      [uuidV7(), tenantId, membershipId, { en: 'Sara Nasser', ar: 'سارة ناصر' }, businessEmail],
    );
  };

  const preference = async (tenantId: string, membershipId: string, language: string) => {
    await fixture.admin.query(
      `insert into user_preference
         (id, tenant_id, membership_id, language, calendar, time_zone, numerals,
          created_at, created_by, updated_at, updated_by, version)
       values ($1, $2, $3, $4, 'gregorian', 'Asia/Amman', 'western', now(), 'test', now(), 'test', 1)`,
      [uuidV7(), tenantId, membershipId, language],
    );
  };

  it('answers the business email and chosen language in the tenant in context', async () => {
    const user = await fixture.seedUser('platform-sara');
    const membership = await fixture.seedMembership(TENANT_A, user);
    await profile(TENANT_A, membership, 'sara@nour.example');
    await preference(TENANT_A, membership, 'ar');

    await expect(inTenant(TENANT_A, () => book.addressOf(user))).resolves.toEqual({
      email: 'sara@nour.example',
      language: 'ar',
    });
  });

  it('answers the address each company recorded, never another tenant’s', async () => {
    const user = await fixture.seedUser('platform-sara');
    const inA = await fixture.seedMembership(TENANT_A, user);
    const inB = await fixture.seedMembership(TENANT_B, user);
    await profile(TENANT_A, inA, 'sara@nour.example');
    await profile(TENANT_B, inB, 'sara@jasmine.example');

    await expect(inTenant(TENANT_B, () => book.addressOf(user))).resolves.toEqual({
      email: 'sara@jasmine.example',
    });
  });

  it('has no address for a member of another tenant only', async () => {
    const user = await fixture.seedUser('platform-sara');
    const membership = await fixture.seedMembership(TENANT_A, user);
    await profile(TENANT_A, membership, 'sara@nour.example');

    await expect(inTenant(TENANT_B, () => book.addressOf(user))).resolves.toBeUndefined();
  });

  it('has no address without a business email, rather than guessing one', async () => {
    const user = await fixture.seedUser('platform-sara');
    await profile(TENANT_A, await fixture.seedMembership(TENANT_A, user));

    await expect(inTenant(TENANT_A, () => book.addressOf(user))).resolves.toBeUndefined();
  });

  it('does not write to somebody who has left', async () => {
    const user = await fixture.seedUser('platform-sara');
    const membership = await fixture.seedMembership(TENANT_A, user);
    await profile(TENANT_A, membership, 'sara@nour.example');
    await fixture.admin.query(
      `update tenant_membership set status = 'ended', ended_at = now() where id = $1`,
      [membership],
    );

    await expect(inTenant(TENANT_A, () => book.addressOf(user))).resolves.toBeUndefined();
  });
});
