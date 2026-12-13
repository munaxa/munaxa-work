import { runInContext, uuidV7, type DomainEvent, type EventDispatcher } from '@work/kernel';
import { PostgresUnitOfWork } from '@work/persistence';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  EMPLOYMENT_HAS_ANOTHER_LOGIN,
  addEmployeeLoginHandler,
} from '../application/employee-login.use-case.js';
import { isAnotherHolder, ONE_HOLDER_INDEX } from '../application/employment-link-holder.js';
import { linkEmploymentHandler } from '../application/employment-linking.use-case.js';
import type { IdentityDependencies } from '../application/identity-dependencies.js';
import { ConfiguredTenantSettingsForTest } from '../application/test-settings.js';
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

  /**
   * The index's refusal rolls the handler's whole transaction back (review 02 Addendum 3, L-A).
   * The holder is suspended, so the handlers' own read does not see them and the insert reaches
   * the index: what the handler wrote before it must not survive, and none of its events may be
   * dispatched.
   */
  describe('a refusal by the index, through the real unit of work', () => {
    const published: DomainEvent[] = [];
    const recording: EventDispatcher = {
      register: () => undefined,
      dispatch: (events) => {
        published.push(...events);
        return Promise.resolve();
      },
    };
    const dependencies = (): IdentityDependencies => ({
      unitOfWork: new PostgresUnitOfWork(fixture.application, recording),
      stores: fixture.stores,
      settings: new ConfiguredTenantSettingsForTest(),
      clock: { now: () => new Date() },
    });
    const asAdministrator = <T>(work: () => Promise<T>): Promise<T> =>
      runInContext(
        { tenantId: TENANT_A, correlationId: uuidV7(), actor: 'user:admin', userId: uuidV7() },
        work,
      );
    const refused = {
      ok: false,
      error: { kind: 'conflict', reason: EMPLOYMENT_HAS_ANOTHER_LOGIN },
    };

    const suspendedHolder = async (): Promise<void> => {
      const holder = await member(TENANT_A);
      await insert(TENANT_A, linkOf(TENANT_A, holder));
      await fixture.admin.query(`update tenant_membership set status = 'suspended' where id = $1`, [
        holder,
      ]);
    };

    beforeEach(() => {
      published.length = 0;
    });

    it('linking: the incumbent primary is not demoted, and its event is not dispatched', async () => {
      await suspendedHolder();
      const taker = await member(TENANT_A);
      const own = { ...linkOf(TENANT_A, taker), employmentId: uuidV7() };
      await insert(TENANT_A, own);

      const result = await asAdministrator(() =>
        linkEmploymentHandler(dependencies()).handle({
          commandName: 'identity.link-employment',
          membershipId: taker,
          employmentId: JOB,
          isPrimary: true,
        }),
      );

      expect(result).toEqual(refused);
      expect(published).toEqual([]);
      const links = await fixture.admin.query<{ employment_id: string; is_primary: boolean }>(
        `select employment_id, is_primary from employment_link where membership_id = $1`,
        [taker],
      );
      expect(links.rows).toEqual([{ employment_id: own.employmentId, is_primary: true }]);
    });

    it('adding a login: the person is not admitted, and nothing is dispatched', async () => {
      await suspendedHolder();
      const platformUserId = `platform-${uuidV7()}`;

      const result = await asAdministrator(() =>
        addEmployeeLoginHandler(dependencies()).handle({
          commandName: 'identity.add-employee-login',
          platformUserId,
          employmentId: JOB,
        }),
      );

      expect(result).toEqual(refused);
      expect(published).toEqual([]);
      const admitted = await fixture.admin.query(
        `select m.id from tenant_membership m join workforce_user u on u.id = m.workforce_user_id
          where u.platform_user_id = $1`,
        [platformUserId],
      );
      expect(admitted.rows).toEqual([]);
    });
  });

  it('the job card names a suspended holder, who still holds the job (I-β)', async () => {
    await insert(TENANT_A, linkOf(TENANT_A, await member(TENANT_A)));
    await fixture.admin.query(`update tenant_membership set status = 'suspended'`);
    const holder = await fixture.asTenant(TENANT_A, (transaction) =>
      fixture.stores.memberships.holderOfEmployment(transaction, JOB),
    );
    expect(holder?.status).toBe('suspended');
    expect(
      await fixture.asTenant(TENANT_A, (transaction) =>
        fixture.stores.memberships.holderOfEmployment(transaction, uuidV7()),
      ),
    ).toBeUndefined();
  });

  it('answers which jobs are held, in this tenant only (Home\'s "Without a login")', async () => {
    await insert(TENANT_A, linkOf(TENANT_A, await member(TENANT_A)));
    const other = uuidV7();
    expect(
      await fixture.asTenant(TENANT_A, (transaction) =>
        fixture.stores.memberships.heldEmployments(transaction, [JOB, other]),
      ),
    ).toEqual([JOB]);
    expect(
      await fixture.asTenant(TENANT_B, (transaction) =>
        fixture.stores.memberships.heldEmployments(transaction, [JOB]),
      ),
    ).toEqual([]);
  });
});
