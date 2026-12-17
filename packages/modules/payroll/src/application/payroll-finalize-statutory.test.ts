import { describe, expect, it } from 'vitest';

import type { AccountingLineView } from '../contracts/views.js';
import type { CountryRulePort } from '../domain/country-rule.js';
import { ADMIN, APPROVER, calculated, configured } from './payroll-scenarios.js';
import { ask, attempt, send } from './payroll-test-harness.js';

/**
 * A run that withholds Social Security and income tax finalizes, and its journal balances.
 *
 * Found by the owner's full-month test (17 Dec 2026): a result is read without its lines, so the
 * journal had no Social Security or tax credits and every such run was refused as
 * `accounting_unbalanced`. Gross JOD 1,000.000: employee SSC 7.5% (75.000), company SSC 14.25%
 * (142.500), income tax 12.500, net 912.500.
 */

const detail = {
  packId: 'jo-test',
  packVersion: '1',
  ruleIds: ['TEST'],
  explanationEn: 'test',
  explanationAr: 'اختبار',
  warnings: [],
} as const;

const statutory: CountryRulePort = {
  apply: (input) => ({
    earnings: [],
    deductions: [
      {
        code: 'jo.ssc',
        payrollTreatmentCode: 'statutory',
        amount: { ...input.gross, amountMinor: 75_000n },
        calculationReason: 'ssc',
        statutorySourceCode: 'JO-SSC',
        statutory: {
          ...detail,
          employeeRateBasisPoints: 750,
          employerRateBasisPoints: 1_425,
          employerContributionMinor: '142500',
          liabilityKind: 'social_security',
        },
      },
      {
        code: 'jo.income-tax',
        payrollTreatmentCode: 'statutory',
        amount: { ...input.gross, amountMinor: 12_500n },
        calculationReason: 'tax',
        statutorySourceCode: 'JO-TAX',
        statutory: { ...detail, liabilityKind: 'income_tax' },
      },
    ],
  }),
};

const total = (lines: readonly AccountingLineView[], direction: string): bigint =>
  lines
    .filter((line) => line.direction === direction)
    .reduce((sum, line) => sum + BigInt(line.amount.amountMinor), 0n);

describe('finalizing a run with Social Security and income tax', () => {
  it('finalizes, and books both to their own payable accounts', async () => {
    const configuration = await configured({ countryRules: statutory });
    const { harness } = configuration;
    const { payrollRunId } = await calculated(configuration);

    await harness.as(APPROVER, () =>
      send(harness, { commandName: 'payroll.approve', payrollRunId }),
    );
    const finalized = await harness.as(ADMIN, () =>
      attempt(harness, { commandName: 'payroll.finalize', payrollRunId }),
    );
    expect(finalized.ok).toBe(true);

    const journal = await harness.as(ADMIN, () =>
      ask<{ items: readonly AccountingLineView[] }>(harness, {
        queryName: 'payroll.accounting-output',
        payrollRunId,
      }),
    );
    const amountFor = (purpose: string): string | undefined =>
      journal.items.find((line) => line.purpose === purpose)?.amount.amountMinor;

    expect(total(journal.items, 'debit')).toBe(total(journal.items, 'credit'));
    expect(amountFor('employer_social_security')).toBe('142500');
    expect(amountFor('social_security_payable')).toBe('217500');
    expect(amountFor('income_tax_payable')).toBe('12500');
    expect(amountFor('net_pay')).toBe('912500');
  });
});
