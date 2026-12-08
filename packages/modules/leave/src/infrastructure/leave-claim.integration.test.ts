import { uuidV7 } from '@work/kernel';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  CONNECTION,
  TENANT_A,
  TENANT_B,
  openLeaveFixture,
  requireDatabaseInCi,
  type LeaveFixture,
} from './leave-database.fixture.js';
import type { ClaimState, ClaimTypeState } from '../domain/leave-claim.js';

/**
 * Overtime and expense claims (ADR-0087), in PostgreSQL: they come back as stored, a decision on
 * one's own claim is refused by the database, and another company never sees them.
 */

const describeIfDatabase = CONNECTION === undefined ? describe.skip : describe;

requireDatabaseInCi('Leave claims');

describeIfDatabase('Leave claims, in PostgreSQL', () => {
  let fixture: LeaveFixture;
  let employmentId: string;

  const aType = (): ClaimTypeState => ({
    id: uuidV7(),
    tenantId: TENANT_A,
    kind: 'expense',
    code: 'vehicle-fuel',
    name: { en: 'Vehicle fuel', ar: 'وقود المركبة' },
    approvalSteps: ['line_manager', 'hr'],
    attachmentRequired: true,
    currency: 'JOD',
    active: true,
    version: 1,
  });

  const aClaim = (type: ClaimTypeState): ClaimState => ({
    id: uuidV7(),
    tenantId: TENANT_A,
    employmentId,
    claimTypeId: type.id,
    kind: 'expense',
    workDate: '2026-06-10',
    amount: '12.500',
    currency: 'JOD',
    note: 'Client visit',
    approvalSteps: type.approvalSteps,
    state: 'pending_approval',
    requestedBy: 'user:sara',
    requestedAt: new Date('2026-06-11T08:00:00Z'),
    version: 1,
  });

  beforeAll(async () => {
    fixture = await openLeaveFixture('leave_fixture_role');
  });

  afterAll(async () => {
    await fixture.close();
  });

  beforeEach(async () => {
    await fixture.truncate();
    employmentId = await fixture.seedEmployment(TENANT_A, '2024-01-15');
  });

  it('stores a type, a claim and its decisions, and reads them back', async () => {
    const type = aType();
    const claim = aClaim(type);

    const [found, listed, decisions] = await fixture.asTenant(TENANT_A, async (transaction) => {
      const claims = fixture.stores.claims;

      await claims.insertType(transaction, type);
      await claims.insert(transaction, claim);
      await claims.insertDecision(transaction, {
        id: uuidV7(),
        tenantId: TENANT_A,
        claimId: claim.id,
        sequence: 1,
        step: 'line_manager',
        decision: 'approved',
        decidedBy: 'user:omar',
        requestedBy: claim.requestedBy,
        decidedAt: new Date(),
      });
      await claims.update(transaction, { ...claim, state: 'approved' }, 1);
      return [
        await claims.byId(transaction, claim.id),
        await claims.list(transaction, { employmentIds: [employmentId], limit: 10 }),
        await claims.decisions(transaction, claim.id),
      ];
    });

    expect([found?.amount, found?.workDate, found?.state, found?.version]).toEqual([
      '12.500',
      '2026-06-10',
      'approved',
      2,
    ]);
    expect(listed).toHaveLength(1);
    expect(decisions.map((one) => one.step)).toEqual(['line_manager']);
  });

  it('refuses a decision on one’s own claim, and another company never sees the claim', async () => {
    const type = aType();
    const claim = aClaim(type);

    await fixture.asTenant(TENANT_A, async (transaction) => {
      await fixture.stores.claims.insertType(transaction, type);
      await fixture.stores.claims.insert(transaction, claim);
    });
    await expect(
      fixture.asTenant(TENANT_A, (transaction) =>
        fixture.stores.claims.insertDecision(transaction, {
          id: uuidV7(),
          tenantId: TENANT_A,
          claimId: claim.id,
          sequence: 1,
          step: 'hr',
          decision: 'approved',
          decidedBy: claim.requestedBy,
          requestedBy: claim.requestedBy,
          decidedAt: new Date(),
        }),
      ),
    ).rejects.toThrow(/leave_claim_decision_self_check|check constraint/);

    const elsewhere = await fixture.asTenant(TENANT_B, (transaction) =>
      fixture.stores.claims.byId(transaction, claim.id),
    );

    expect(elsewhere).toBeUndefined();
  });
  it('finds the approved overtime worked inside a period, oldest first (8 Dec 2026)', async () => {
    const type: ClaimTypeState = {
      ...aType(),
      kind: 'overtime',
      code: 'overtime-rest-day',
      attachmentRequired: false,
    };
    const { currency: _currency, ...overtimeType } = type;
    const overtime = (workDate: string, state: ClaimState['state']): ClaimState => {
      const { amount: _amount, currency: _c, ...rest } = aClaim(overtimeType);
      return {
        ...rest,
        id: uuidV7(),
        kind: 'overtime',
        workDate,
        startMinute: 540,
        endMinute: 780,
        state,
      };
    };
    const inside = overtime('2026-06-12', 'approved');
    const earlier = overtime('2026-06-05', 'approved');
    const pending = overtime('2026-06-13', 'pending_approval');
    const outside = overtime('2026-05-30', 'approved');

    const found = await fixture.asTenant(TENANT_A, async (transaction) => {
      await fixture.stores.claims.insertType(transaction, overtimeType);
      for (const one of [inside, earlier, pending, outside]) {
        await fixture.stores.claims.insert(transaction, one);
      }
      return fixture.stores.claims.approvedOvertime(transaction, [employmentId], {
        from: '2026-06-01',
        to: '2026-06-30',
        limit: 100,
      });
    });

    expect(found.map((one) => one.workDate)).toEqual(['2026-06-05', '2026-06-12']);
    const other = await fixture.asTenant(TENANT_B, (transaction) =>
      fixture.stores.claims.approvedOvertime(transaction, [employmentId], {
        from: '2026-06-01',
        to: '2026-06-30',
        limit: 100,
      }),
    );
    expect(other).toEqual([]);
  });
});
