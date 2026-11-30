import { uuidV7 } from '@work/kernel';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { isAnotherHolder, ONE_HOLDER_INDEX } from '../application/employment-link-holder.js';
import type { EmploymentLinkState } from '../domain/employment-link.js';

import {
  CONNECTION,
  TENANT_A,
  TENANT_B,
  openIdentityFixture,
  requireDatabaseInCi,
  type IdentityFixture,
} from './identity-database.fixture.js';

/**
 * One live holder per job, decided by PostgreSQL (security review 02, Addendum 2, L-2).
 *
 * Linking a job and adding an employee login read the holders before they insert, and two
 * requests at once both read "nobody". `employment_link_one_holder_key` refuses the second insert
 * whoever's membership the first one holds, and the error it raises through the real repository is
 * the one `isAnotherHolder` recognises, so both handlers answer
 * `identity.employment_has_another_login` rather than a five-hundred.
 */

requireDatabaseInCi("Workforce Identity's one-holder suite");

const suite = CONNECTION === undefined ? describe.skip : describe;

const JOB = '01930000-0000-7000-8000-0000000000a1';

suite('one live holder per job, in PostgreSQL', () => {
  let fixture: IdentityFixture;

  beforeAll(async () => {
    fixture = await openIdentityFixture('work_one_holder_test');
  });

  afterAll(async () => {
    await fixture.truncate();
    await fixture.close();
  });

  beforeEach(async () => {
    await fixture.truncate();
  });

  const member = async (tenantId: string): Promise<string> =>
    fixture.seedMembership(tenantId, await fixture.seedUser(`platform-${uuidV7()}`));

  const linkOf = (tenantId: string, membershipId: string): EmploymentLinkState => ({
    id: uuidV7(),
    tenantId,
    membershipId,
    employmentId: JOB,
    isPrimary: true,
    status: 'linked',
    linkedAt: new Date(),
    version: 0,
  });

  const insert = (tenantId: string, link: EmploymentLinkState) =>
    fixture.asTenant(tenantId, (transaction) =>
      fixture.stores.employmentLinks.insert(transaction, link),
    );

  it('refuses a second live link for one job through the repository, as isAnotherHolder reads it', async () => {
    await insert(TENANT_A, linkOf(TENANT_A, await member(TENANT_A)));
    const second = await member(TENANT_A);

    const refused: unknown = await insert(TENANT_A, linkOf(TENANT_A, second)).catch(
      (error: unknown) => error,
    );

    expect(refused).toMatchObject({ code: '23505', constraint: ONE_HOLDER_INDEX });
    expect(isAnotherHolder(refused)).toBe(true);
  });

  it('counts a suspended holder whose job is still linked', async () => {
    const suspended = await member(TENANT_A);
    await insert(TENANT_A, linkOf(TENANT_A, suspended));
    await fixture.admin.query(`update tenant_membership set status = 'suspended' where id = $1`, [
      suspended,
    ]);

    const refused: unknown = await insert(TENANT_A, linkOf(TENANT_A, await member(TENANT_A))).catch(
      (error: unknown) => error,
    );
    expect(isAnotherHolder(refused)).toBe(true);
  });

  it('frees the job once the link is unlinked or deleted, and leaves other tenants alone', async () => {
    const first = linkOf(TENANT_A, await member(TENANT_A));
    await insert(TENANT_A, first);
    await fixture.admin.query(
      `update employment_link set status = 'unlinked', unlinked_at = now() where id = $1`,
      [first.id],
    );
    const second = linkOf(TENANT_A, await member(TENANT_A));
    await insert(TENANT_A, second);
    await fixture.admin.query(
      `update employment_link set deleted_at = now(), deleted_by = 'test' where id = $1`,
      [second.id],
    );
    await insert(TENANT_A, linkOf(TENANT_A, await member(TENANT_A)));
    // The same employment identifier in another tenant is another tenant's job.
    await insert(TENANT_B, linkOf(TENANT_B, await member(TENANT_B)));

    const live = await fixture.admin.query<{ tenant_id: string }>(
      `select tenant_id from employment_link
        where employment_id = $1 and status = 'linked' and deleted_at is null`,
      [JOB],
    );
    expect(live.rows.map((row) => row.tenant_id).sort()).toStrictEqual([TENANT_A, TENANT_B].sort());
  });
});
