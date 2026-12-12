import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiOutcome } from '../shell/api-request';
import { translator } from '../shell/locale';
import type { ReportRequest } from './request';

/**
 * The tax lists and payroll cost by department (8 Dec 2026): exact to the fils, only finalized
 * runs counted, and the national contribution kept apart from income tax.
 */

const answers = new Map<string, unknown>();
const refusedPaths: string[] = [];

vi.mock('../shell/api-request', () => ({
  apiOutcome: (path: string): Promise<ApiOutcome<unknown>> => {
    // The workforce is read as on the last day; the stand-in answers the same for any date.
    const bare = path.replace(/[?&]page=\d+&size=\d+$/u, '').replace(/\?asOf=[\d-]+$/u, '');
    if (refusedPaths.some((prefix) => bare.startsWith(prefix))) {
      return Promise.resolve({ kind: 'forbidden' });
    }
    return Promise.resolve(
      answers.has(bare) ? { kind: 'ok', value: answers.get(bare) } : { kind: 'missing' },
    );
  },
}));

const { taxWithholding, taxYear } = await import('./tax-reports');
const { payrollCost } = await import('./cost-report');
const { ReportRefused } = await import('./sources');

const NOV = '6f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';
const OCT = '7a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d';
const SEP = '8b3c4d5e-6f7a-4b2c-9d3e-4f5a6b7c8d9e';

const money = (minor: string) => ({
  amountMinor: minor,
  amount: (Number(minor) / 1000).toFixed(3),
  currencyCode: 'JOD',
  currencyExponent: 3,
});

const result = (id: string, runId: string, employmentId: string, gross: string) => ({
  payrollResultId: id,
  payrollRunId: runId,
  employmentId,
  currencyCode: 'JOD',
  currencyExponent: 3,
  gross: money(gross),
  totalDeductions: money('0'),
  net: money(gross),
});

const ssc = (employee: string, employer: string) => ({
  deductionCode: 'jo-ssc-employee',
  amount: money(employee),
  detail: {
    statutory: {
      warnings: [],
      liabilityKind: 'social_security',
      employerRateBasisPoints: 1425,
      employerContributionMinor: employer,
    },
  },
});
const tax = (minor: string) => ({
  deductionCode: 'jo-income-tax',
  amount: money(minor),
  detail: { statutory: { warnings: [], liabilityKind: 'income_tax' } },
});
const national = (minor: string) => ({
  deductionCode: 'jo-national-contribution',
  amount: money(minor),
  detail: { statutory: { warnings: [], liabilityKind: 'income_tax' } },
});
const loan = (minor: string) => ({ deductionCode: 'LOAN', amount: money(minor), detail: {} });

const period = (id: string, start: string, end: string) => ({
  payrollPeriodId: id,
  code: start.slice(0, 7),
  periodStart: start,
  periodEnd: end,
});
const run = (id: string, periodId: string, status: string) => ({
  payrollRunId: id,
  payrollPeriodId: periodId,
  payrollGroupId: 'g1',
  runSequence: 1,
  status,
});

const request = (overrides: Partial<ReportRequest> = {}): ReportRequest => ({
  language: 'en',
  t: translator('en'),
  from: '2026-01-01',
  to: '2026-12-31',
  today: '2026-12-08',
  ...overrides,
});

/** The run's results bundled with their deduction lines, as `GET /payroll/runs/:id/deductions`. */
const bundle = (runId: string): void => {
  const results = (answers.get(`/payroll/runs/${runId}/results`) ?? { items: [] }) as {
    items: { payrollResultId: string }[];
  };
  answers.set(`/payroll/runs/${runId}/deductions`, {
    items: results.items.map((result) => ({
      result,
      deductions:
        (
          answers.get(`/payroll/results/${result.payrollResultId}/deductions`) as
            { items: unknown[] } | undefined
        )?.items ?? [],
    })),
  });
};

beforeEach(() => {
  answers.set('/payroll/periods', {
    items: [
      period('p-sep', '2026-09-01', '2026-09-30'),
      period('p-oct', '2026-10-01', '2026-10-31'),
      period('p-nov', '2026-11-01', '2026-11-30'),
    ],
  });
  answers.set('/payroll/runs', {
    items: [
      run(NOV, 'p-nov', 'finalized'),
      run(OCT, 'p-oct', 'finalized'),
      run(SEP, 'p-sep', 'reversed'),
    ],
  });
  answers.set(`/payroll/runs/${NOV}`, run(NOV, 'p-nov', 'finalized'));
  answers.set(`/payroll/runs/${NOV}/results`, {
    items: [result('n1', NOV, 'e1', '2000000'), result('n2', NOV, 'e2', '500000')],
  });
  answers.set(`/payroll/runs/${OCT}/results`, { items: [result('o1', OCT, 'e1', '2000000')] });
  answers.set(`/payroll/runs/${SEP}/results`, { items: [result('s1', SEP, 'e1', '9999000')] });
  answers.set('/payroll/results/n1/deductions', {
    items: [ssc('150000', '285000'), tax('120500'), national('0'), loan('50000')],
  });
  answers.set('/payroll/results/n2/deductions', { items: [ssc('37500', '71250')] });
  answers.set('/payroll/results/o1/deductions', {
    items: [ssc('150000', '285000'), tax('120500'), national('1000')],
  });
  answers.set('/payroll/results/s1/deductions', { items: [tax('999000')] });
  answers.set('/employments', {
    items: [
      {
        employmentId: 'e1',
        personId: 'x1',
        employmentNumber: 'EMP-1',
        status: 'active',
        employmentTypeCode: 'full_time',
        startDate: '2020-01-01',
        originalHireDate: '2020-01-01',
        assignment: { unitId: 'u-sales' },
      },
      {
        employmentId: 'e2',
        personId: 'x2',
        employmentNumber: 'EMP-2',
        status: 'active',
        employmentTypeCode: 'full_time',
        startDate: '2020-01-01',
        originalHireDate: '2020-01-01',
        assignment: { unitId: 'u-ops' },
      },
    ],
  });
  answers.set('/organization/units', {
    items: [
      { id: 'u-sales', code: 'SALES', name: { en: 'Sales' } },
      { id: 'u-ops', code: 'OPS', name: { en: 'Operations' } },
    ],
  });
  bundle(NOV);
  bundle(OCT);
  bundle(SEP);
});

afterEach(() => {
  answers.clear();
  refusedPaths.length = 0;
});

describe('income tax withheld in one pay run', () => {
  it('keeps income tax and the national contribution apart, and leaves other deductions out', async () => {
    const [people, totals] = await taxWithholding(request({ runId: NOV }));
    expect(people?.rows[0]).toEqual([
      'EMP-1',
      '',
      'Sales',
      'JOD',
      '2000.000',
      '150.000',
      '120.500',
      '0.000',
      '120.500',
    ]);
    expect(totals?.rows).toEqual([
      ['Gross pay', '2500.000'],
      ['Employee share', '187.500'],
      ['Income tax', '120.500'],
      ['National contribution', '0.000'],
      ['Total withheld', '120.500'],
    ]);
  });

  it('is refused, not emptied, for a reader the API refuses', async () => {
    refusedPaths.push('/payroll/runs');
    await expect(taxWithholding(request({ runId: NOV }))).rejects.toBeInstanceOf(ReportRefused);
  });
});

describe('income tax for the year', () => {
  it('adds the finalized runs per person and leaves the reversed run out', async () => {
    const [people] = await taxYear(request());
    expect(people?.rows).toEqual([
      ['EMP-1', '', 'Sales', 'JOD', 2, '4000.000', '300.000', '241.000', '1.000', '242.000'],
      ['EMP-2', '', 'Operations', 'JOD', 1, '500.000', '37.500', '0.000', '0.000', '0.000'],
    ]);
  });

  it('counts only runs whose period ends inside the dates', async () => {
    const [people] = await taxYear(request({ from: '2026-11-01', to: '2026-11-30' }));
    expect(people?.rows[0]?.[4]).toBe(1);
  });
});

describe('payroll cost by department', () => {
  it('adds gross and the company share per department and month', async () => {
    const [byMonth, wide] = await payrollCost(request());
    expect(byMonth?.rows).toEqual([
      ['Operations', '2026-11', 'JOD', 1, '500.000', '71.250', '571.250'],
      ['Sales', '2026-10', 'JOD', 1, '2000.000', '285.000', '2285.000'],
      ['Sales', '2026-11', 'JOD', 1, '2000.000', '285.000', '2285.000'],
    ]);
    expect(wide?.rows).toEqual([
      ['Operations', 'JOD', '0.000', '571.250', '571.250'],
      ['Sales', 'JOD', '2285.000', '2285.000', '4570.000'],
      ['Total', 'JOD', '2285.000', '2856.250', '5141.250'],
    ]);
  });
});

describe('the company provident fund share (security review of work#154, L-1)', () => {
  it('counts the company share of the provident fund as cost', async () => {
    const provident = {
      deductionCode: 'provident-fund',
      amount: money('10000'),
      detail: { provident: { employerContributionMinor: '10000' } },
    };
    answers.set('/payroll/results/n2/deductions', { items: [ssc('37500', '71250'), provident] });
    bundle(NOV);
    const [byMonth] = await payrollCost(request());
    expect(byMonth?.rows[0]).toEqual([
      'Operations',
      '2026-11',
      'JOD',
      1,
      '500.000',
      '81.250',
      '581.250',
    ]);
  });
});

describe('more than one currency (security review L-1)', () => {
  it('never adds currencies together, and counts a month once', async () => {
    const usd = {
      ...result('n3', NOV, 'e1', '100000'),
      currencyCode: 'USD',
      currencyExponent: 2,
      gross: { amountMinor: '10000', amount: '100.00', currencyCode: 'USD', currencyExponent: 2 },
    };
    answers.set(`/payroll/runs/${NOV}/deductions`, {
      items: [
        ...((answers.get(`/payroll/runs/${NOV}/deductions`) as { items: unknown[] }).items ?? []),
        { result: usd, deductions: [] },
      ],
    });
    const [people, totals] = await taxYear(request());
    const emp1 = (people?.rows ?? []).filter((row) => row[0] === 'EMP-1');
    expect(emp1.map((row) => [row[3], row[4], row[5]])).toEqual([
      ['JOD', 2, '4000.000'],
      ['USD', 1, '100.00'],
    ]);
    expect(totals?.rows[0]).toEqual(['Gross pay (JOD)', '4500.000']);
    expect(totals?.rows[5]).toEqual(['Gross pay (USD)', '100.00']);
  });
});
