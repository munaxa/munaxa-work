import { uuidV7 } from '@work/kernel';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { recordReversal } from '../domain/payroll-run.js';
import {
  CONNECTION,
  openPayrollFixture,
  requireDatabaseInCi,
  TENANT_A,
  type PayrollFixture,
} from './payroll-database.fixture.js';
import { aGroup, aPeriod, aResult, aRun, jod } from './payroll-fixtures.js';

/**
 * The independent payroll audit's fixes (9 Dec 2026) against real SQL: the review list read from
 * line detail, the acknowledgement stored on the decision row, and a reversal written finished so it
 * never takes the period's one open slot.
 */

requireDatabaseInCi('Payroll pay once and review');

describe.skipIf(CONNECTION === undefined)('pay once and review, in PostgreSQL', () => {
  let fixture: PayrollFixture;

  beforeAll(async () => {
    fixture = await openPayrollFixture('payroll_fixture_pay_once');
  });

  afterAll(async () => {
    await fixture.close();
  });

  beforeEach(async () => {
    await fixture.truncate();
  });

  it('lists review codes from earning and deduction lines, one row per result', async () => {
    const employmentId = await fixture.seedEmployment(TENANT_A);

    const items = await fixture.asTenant(TENANT_A, async (transaction) => {
      const group = aGroup();
      const period = aPeriod(group.payrollGroupId);
      const run = aRun(period);
      const result = aResult(run.payrollRunId, employmentId);
      const statutory = (warnings: readonly string[]) => ({
        statutory: {
          packId: 'jo',
          packVersion: 'test',
          ruleIds: [],
          explanationEn: '',
          explanationAr: '',
          warnings,
        },
      });

      await fixture.stores.groups.insert(transaction, group);
      await fixture.stores.periods.insert(transaction, period);
      await fixture.stores.runs.insert(transaction, run);
      await fixture.stores.results.insertMany(transaction, [result]);
      await fixture.stores.earnings.insertMany(transaction, run.payrollRunId, [
        {
          resultId: result.payrollResultId,
          line: {
            earningLineId: uuidV7(),
            employmentId,
            sequence: 0,
            earningSource: 'country_rule',
            componentCode: 'jo-overtime-125',
            payrollTreatmentCode: 'jo.overtime',
            amount: jod(10_000n),
            calculationReason: 'test',
            detail: statutory(['overtime_paid_late']),
          },
        },
      ]);
      await fixture.stores.deductions.insertMany(transaction, run.payrollRunId, [
        {
          resultId: result.payrollResultId,
          line: {
            deductionLineId: uuidV7(),
            employmentId,
            sequence: 1,
            deductionSource: 'statutory',
            deductionCode: 'jo-ssc-employee',
            payrollTreatmentCode: 'statutory',
            amount: jod(75_000n),
            calculationReason: 'test',
            detail: statutory(['ssc_wage_changed_since_january', 'overtime_paid_late']),
            priority: 10,
          },
        },
      ]);

      return fixture.stores.reviews.itemsForRun(transaction, run.payrollRunId);
    });

    expect(items).toEqual([
      {
        payrollResultId: expect.any(String) as string,
        employmentId,
        codes: ['overtime_paid_late', 'ssc_wage_changed_since_january'],
      },
    ]);
  });

  it('stores the acknowledged review on the decision and reads it back', async () => {
    const chain = await fixture.asTenant(TENANT_A, async (transaction) => {
      const group = aGroup();
      const period = aPeriod(group.payrollGroupId);
      const run = aRun(period, { calculatedBy: 'user:preparer', calculatedAt: new Date() });
      await fixture.stores.groups.insert(transaction, group);
      await fixture.stores.periods.insert(transaction, period);
      await fixture.stores.runs.insert(transaction, run);
      await fixture.stores.decisions.insert(transaction, {
        approvalDecisionId: uuidV7(),
        payrollRunId: run.payrollRunId,
        sequence: 1,
        decision: 'approved',
        decidedBy: 'user:approver',
        decidedAt: new Date(),
        requestedBy: 'user:preparer',
        reviewDigest: '1a2b3c4d',
        reviewCount: 3,
      });
      return fixture.stores.decisions.forRun(transaction, run.payrollRunId);
    });

    expect(chain[0]?.reviewDigest).toBe('1a2b3c4d');
    expect(chain[0]?.reviewCount).toBe(3);
  });

  it('writes a reversal finished, so a correction run can take the open slot', async () => {
    await fixture.asTenant(TENANT_A, async (transaction) => {
      const group = aGroup();
      const period = aPeriod(group.payrollGroupId);
      const original = aRun(period, { status: 'reversed', resultCount: 0 });
      await fixture.stores.groups.insert(transaction, group);
      await fixture.stores.periods.insert(transaction, period);
      await fixture.stores.runs.insert(transaction, original);

      const reversal = recordReversal(
        {
          payrollRunId: uuidV7(),
          payrollPeriodId: period.payrollPeriodId,
          payrollGroupId: group.payrollGroupId,
          runSequence: 2,
          runKind: 'reversal',
          calculationVersion: original.calculationVersion,
          ruleSetDigest: original.ruleSetDigest,
          eligibilityRuleVersion: 1,
          reversalOfRunId: original.payrollRunId,
        },
        new Date(),
        'user:payroll-administrator',
      );
      await fixture.stores.runs.insert(transaction, reversal);
      // The active index would refuse this if the reversal still held the open slot.
      await fixture.stores.runs.insert(
        transaction,
        aRun(period, { runSequence: 3, runKind: 'correction', status: 'draft', resultCount: 0 }),
      );

      const stored = await fixture.stores.runs.byId(transaction, reversal.payrollRunId);
      expect(stored?.status).toBe('finalized');
      expect(stored?.finalizedBy).toBe('user:payroll-administrator');
    });
  });
});
