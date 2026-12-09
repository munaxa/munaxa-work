import { describe, expect, it } from 'vitest';

import { ADMIN, APPROVER, calculated, configured } from './payroll-scenarios.js';
import { ask, attempt } from './payroll-test-harness.js';
import type { CountryRulePort } from '../domain/country-rule.js';
import type { PayrollApprovalChainView, PayrollRunReviewView } from '../contracts/views.js';

/**
 * Nobody approves a run whose review points they were not shown (independent payroll audit,
 * 9 Dec 2026, finding 11). The pack's review codes used to live only on the payslip somebody
 * happened to open.
 */

const flagging = (codes: readonly string[]): CountryRulePort => ({
  apply: (input) => ({
    earnings: [],
    deductions: [
      {
        code: 'tax',
        payrollTreatmentCode: 'statutory',
        amount: { amountMinor: 10_000n, currencyCode: input.currencyCode, currencyExponent: 3 },
        calculationReason: 'test_tax',
        statutorySourceCode: 'TEST',
        statutory: {
          packId: 'test',
          packVersion: '1',
          ruleIds: [],
          explanationEn: 'Tax',
          explanationAr: 'ضريبة',
          warnings: codes,
        },
      },
    ],
  }),
});

const reviewOf = (configuration: Awaited<ReturnType<typeof configured>>, payrollRunId: string) =>
  configuration.harness.as(APPROVER, () =>
    ask<PayrollRunReviewView>(configuration.harness, {
      queryName: 'payroll.run-review',
      payrollRunId,
    }),
  );

const approve = (
  configuration: Awaited<ReturnType<typeof configured>>,
  payrollRunId: string,
  reviewDigest?: string,
) =>
  configuration.harness.as(APPROVER, () =>
    attempt(configuration.harness, {
      commandName: 'payroll.approve',
      payrollRunId,
      ...(reviewDigest === undefined ? {} : { reviewDigest }),
    }),
  );

describe('review before approval', () => {
  it('lists each person with review codes, and refuses approval that did not acknowledge them', async () => {
    const configuration = await configured({
      employments: 2,
      countryRules: flagging(['ssc_treatment_unconfirmed', 'below_minimum_wage']),
    });
    const run = await calculated(configuration);
    const review = await reviewOf(configuration, run.payrollRunId);

    expect(review.items).toHaveLength(2);
    expect(review.items[0]?.codes).toEqual(['below_minimum_wage', 'ssc_treatment_unconfirmed']);
    expect(review.digest).toMatch(/^[0-9a-f]{8}$/);

    const refused = await approve(configuration, run.payrollRunId);
    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused)).toContain('payroll.rejection.review_not_acknowledged');
    expect((await approve(configuration, run.payrollRunId, 'deadbeef')).ok).toBe(false);

    expect((await approve(configuration, run.payrollRunId, review.digest)).ok).toBe(true);

    const chain = await configuration.harness.as(ADMIN, () =>
      ask<PayrollApprovalChainView>(configuration.harness, {
        queryName: 'payroll.approval-chain',
        payrollRunId: run.payrollRunId,
      }),
    );
    expect(JSON.stringify(chain)).toContain(review.digest);
  });

  it('approves with no acknowledgement when nothing is flagged', async () => {
    const configuration = await configured({ countryRules: flagging([]) });
    const run = await calculated(configuration);

    expect((await reviewOf(configuration, run.payrollRunId)).items).toEqual([]);
    expect((await approve(configuration, run.payrollRunId)).ok).toBe(true);
  });
});
