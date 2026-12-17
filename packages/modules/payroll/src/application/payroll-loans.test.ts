import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import type { DeductionLineView, PayrollResultView, PayslipView } from '../contracts/views.js';
import type { CountryRulePort } from '../domain/country-rule.js';
import { sourceAnswered } from './cross-module-ports.js';
import type { LoanSourcePort, LoanTerms } from './loan-source-port.js';
import { ADMIN, APPROVER, calculated, configured, employmentFacts } from './payroll-scenarios.js';
import { ask, attempt, send } from './payroll-test-harness.js';

/**
 * Loans (owner, 8 Dec 2026: "HR records loans, payroll deducts"). The gross in every scenario is
 * JOD 1,000.000, so the Art. 47 cap is JOD 100.000.
 */

const LOAN = uuidV7();

const termsOf = (employmentId: string, overrides: Partial<LoanTerms> = {}): LoanTerms => ({
  loanId: LOAN,
  employmentId,
  kind: 'loan',
  currencyCode: 'JOD',
  currencyExponent: 3,
  amountMinor: '300000',
  instalmentMinor: '150000',
  ...overrides,
});

const loansOf = (terms: () => readonly LoanTerms[]): LoanSourcePort => ({
  termsFor: (employmentIds) =>
    Promise.resolve(
      sourceAnswered(
        new Map(
          employmentIds.map((id) => [id, terms().filter((loan) => loan.employmentId === id)]),
        ),
      ),
    ),
});

const capped: CountryRulePort = {
  apply: () => undefined,
  instalmentCap: (countryCode) =>
    countryCode === 'JO' ? { basisPoints: 1_000, ruleId: 'JO-LL-047-A' } : undefined,
};

type Configuration = Awaited<ReturnType<typeof configured>>;

const loanLinesOf = async (
  configuration: Configuration,
  payrollRunId: string,
): Promise<readonly DeductionLineView[]> => {
  const { harness } = configuration;
  const results = await harness.as(ADMIN, () =>
    ask<{ items: readonly PayrollResultView[] }>(harness, {
      queryName: 'payroll.results',
      payrollRunId,
    }),
  );
  const resultId = results.items[0]?.payrollResultId ?? '';
  const lines = await harness.as(ADMIN, () =>
    ask<{ items: readonly DeductionLineView[] }>(harness, {
      queryName: 'payroll.deductions',
      payrollResultId: resultId,
    }),
  );
  return lines.items.filter((line) => line.deductionSource === 'loan_advance');
};

const finalize = async (configuration: Configuration, payrollRunId: string) => {
  const { harness } = configuration;
  await harness.as(APPROVER, () => send(harness, { commandName: 'payroll.approve', payrollRunId }));
  return harness.as(ADMIN, () =>
    attempt(harness, { commandName: 'payroll.finalize', payrollRunId }),
  );
};

const openNext = (configuration: Configuration, month: string, end: string): Promise<string> =>
  configuration.harness.as(ADMIN, async () => {
    const period = await send<{ payrollPeriodId: string }>(configuration.harness, {
      commandName: 'payroll.open-period',
      payrollGroupId: configuration.payrollGroupId,
      code: month,
      periodStart: `${month}-01`,
      periodEnd: end,
      paymentDate: end,
    });
    await send(configuration.harness, {
      commandName: 'payroll.move-period',
      payrollPeriodId: period.payrollPeriodId,
      status: 'open',
      expectedVersion: 1,
    });
    return period.payrollPeriodId;
  });

describe('payroll deducts a recorded loan', () => {
  it('takes the instalment on its own line, naming the loan', async () => {
    let terms: readonly LoanTerms[] = [];
    const configuration = await configured({ loans: loansOf(() => terms) });
    terms = [termsOf(configuration.employmentId)];

    const run = await calculated(configuration);
    const [line] = await loanLinesOf(configuration, run.payrollRunId);

    expect(line?.amount.amountMinor).toBe('150000');
    expect(line?.deductionCode).toBe('loan');
    expect(line?.sourceReference).toBe(LOAN);
    expect(line?.detail.loan?.remainingBeforeMinor).toBe('300000');
  });

  it('caps an instalment at 10% of the wage where the pack says so (Art. 47(A))', async () => {
    let terms: readonly LoanTerms[] = [];
    const configuration = await configured({
      loans: loansOf(() => terms),
      countryRules: capped,
      countryCode: 'JO',
    });
    terms = [termsOf(configuration.employmentId)];

    const run = await calculated(configuration);
    const [line] = await loanLinesOf(configuration, run.payrollRunId);

    expect(line?.amount.amountMinor).toBe('100000');
    expect(line?.calculationReason).toBe('loan_instalment_capped');
    expect(line?.detail.loan?.capRuleId).toBe('JO-LL-047-A');
  });

  it('takes what is left on final pay, within the cap', async () => {
    let terms: readonly LoanTerms[] = [];
    const configuration = await configured({ loans: loansOf(() => terms) });
    const { harness, employmentId } = configuration;
    terms = [termsOf(employmentId, { instalmentMinor: '50000' })];
    harness.employment.set(employmentId, employmentFacts(employmentId, { endDate: '2026-06-30' }));

    const run = await calculated(configuration);
    const [line] = await loanLinesOf(configuration, run.payrollRunId);

    expect(line?.amount.amountMinor).toBe('300000');
    expect(line?.calculationReason).toBe('loan_settled_on_leaving');
  });

  it('never takes pay below zero: the rest stays owed', async () => {
    let terms: readonly LoanTerms[] = [];
    const configuration = await configured({ loans: loansOf(() => terms) });
    terms = [
      termsOf(configuration.employmentId, { amountMinor: '5000000', instalmentMinor: '1500000' }),
    ];

    const run = await calculated(configuration);
    const [line] = await loanLinesOf(configuration, run.payrollRunId);

    expect(line?.amount.amountMinor).toBe('1000000');
    expect(line?.calculationReason).toBe('loan_reduced_to_net_pay');
  });

  it('counts a finalized instalment, so the next month takes the rest, then nothing', async () => {
    let terms: readonly LoanTerms[] = [];
    const configuration = await configured({ loans: loansOf(() => terms) });
    terms = [termsOf(configuration.employmentId, { instalmentMinor: '200000' })];

    const june = await calculated(configuration);
    expect((await finalize(configuration, june.payrollRunId)).ok).toBe(true);

    const julyPeriod = await openNext(configuration, '2026-07', '2026-07-31');
    const july = await calculated({ ...configuration, payrollPeriodId: julyPeriod });
    const [rest] = await loanLinesOf(configuration, july.payrollRunId);
    expect(rest?.amount.amountMinor).toBe('100000');
    expect(rest?.detail.loan?.repaidBeforeMinor).toBe('200000');
    expect((await finalize(configuration, july.payrollRunId)).ok).toBe(true);

    const augustPeriod = await openNext(configuration, '2026-08', '2026-08-31');
    const august = await calculated({ ...configuration, payrollPeriodId: augustPeriod });
    expect(await loanLinesOf(configuration, august.payrollRunId)).toEqual([]);

    const repaid = await configuration.harness.as(ADMIN, () =>
      ask<{ repayments: readonly { amountMinor: string }[] }>(configuration.harness, {
        queryName: 'payroll.loan-repayments',
        loanIds: [LOAN],
      }),
    );
    expect(repaid.repayments.map((one) => one.amountMinor)).toEqual(['200000', '100000']);
  });

  it('shows a finalized instalment on the payslip and takes it off net pay (owner, 17 Dec 2026)', async () => {
    let terms: readonly LoanTerms[] = [];
    const configuration = await configured({ loans: loansOf(() => terms) });
    terms = [termsOf(configuration.employmentId, { kind: 'advance' })];

    const run = await calculated(configuration);
    expect((await finalize(configuration, run.payrollRunId)).ok).toBe(true);

    const { harness } = configuration;
    const results = await harness.as(ADMIN, () =>
      ask<{ items: readonly PayrollResultView[] }>(harness, {
        queryName: 'payroll.results',
        payrollRunId: run.payrollRunId,
      }),
    );
    const payslip = await harness.as(ADMIN, () =>
      ask<PayslipView>(harness, {
        queryName: 'payroll.payslip',
        payrollResultId: results.items[0]?.payrollResultId,
      }),
    );
    const line = payslip.deductions.find((one) => one.deductionSource === 'loan_advance');

    expect(payslip.finalized).toBe(true);
    expect(line?.deductionCode).toBe('salary-advance');
    expect(line?.amount.amountMinor).toBe('150000');
    expect(BigInt(payslip.gross.amountMinor) - BigInt(payslip.net.amountMinor)).toBe(
      BigInt(payslip.totalDeductions.amountMinor),
    );
    expect(BigInt(payslip.totalDeductions.amountMinor) >= 150_000n).toBe(true);
  });

  it('refuses to finalize a run whose loan another run repaid since it was calculated', async () => {
    let terms: readonly LoanTerms[] = [];
    const configuration = await configured({ loans: loansOf(() => terms) });
    terms = [termsOf(configuration.employmentId)];

    const june = await calculated(configuration);
    const julyPeriod = await openNext(configuration, '2026-07', '2026-07-31');
    const july = await calculated({ ...configuration, payrollPeriodId: julyPeriod });

    expect((await finalize(configuration, june.payrollRunId)).ok).toBe(true);
    const refused = await finalize(configuration, july.payrollRunId);
    expect(JSON.stringify(refused)).toContain('loan_repayments_changed');
  });

  it('refuses to finalize a run whose loan HR cancelled after it was calculated (review L-1)', async () => {
    let terms: readonly LoanTerms[] = [];
    const configuration = await configured({ loans: loansOf(() => terms) });
    terms = [termsOf(configuration.employmentId)];
    const june = await calculated(configuration);
    expect(await loanLinesOf(configuration, june.payrollRunId)).toHaveLength(1);

    terms = [];
    const refused = await finalize(configuration, june.payrollRunId);
    expect(JSON.stringify(refused)).toContain('loan_cancelled');

    terms = [termsOf(configuration.employmentId)];
    const again = await configuration.harness.as(ADMIN, () =>
      attempt(configuration.harness, {
        commandName: 'payroll.finalize',
        payrollRunId: june.payrollRunId,
      }),
    );
    expect(again.ok).toBe(true);
  });

  it('blocks an employment when Loans cannot be asked, rather than paying as if nothing were owed', async () => {
    const configuration = await configured({
      loans: { termsFor: () => Promise.resolve({ known: false }) },
    });
    const run = await calculated(configuration);
    expect(run.resultCount).toBe(0);
  });
});
