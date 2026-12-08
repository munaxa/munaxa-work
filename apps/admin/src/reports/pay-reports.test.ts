import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiOutcome } from '../shell/api-request';
import { translator } from '../shell/locale';
import type { ReportRequest } from './request';

/**
 * The pay reports, built against a stand-in API: the sums must be exact to the fils, and a reader
 * the API refuses gets a refusal, never a file with empty pay columns.
 */

const answers = new Map<string, unknown>();
const refusedPaths: string[] = [];

vi.mock('../shell/api-request', () => ({
  apiOutcome: (path: string): Promise<ApiOutcome<unknown>> => {
    const bare = path.replace(/[?&]page=\d+&size=\d+$/u, '');
    if (refusedPaths.some((prefix) => bare.startsWith(prefix))) {
      return Promise.resolve({ kind: 'forbidden' });
    }
    return Promise.resolve(
      answers.has(bare) ? { kind: 'ok', value: answers.get(bare) } : { kind: 'missing' },
    );
  },
}));

const { payrollSummary, socialSecurity } = await import('./pay-reports');
const { ReportRefused } = await import('./sources');

const RUN = '6f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';
const money = (minor: string) => ({
  amountMinor: minor,
  amount: (Number(minor) / 1000).toFixed(3),
  currencyCode: 'JOD',
  currencyExponent: 3,
});

const result = (
  id: string,
  employmentId: string,
  gross: string,
  deductions: string,
  net: string,
) => ({
  payrollResultId: id,
  employmentId,
  currencyCode: 'JOD',
  currencyExponent: 3,
  gross: money(gross),
  totalDeductions: money(deductions),
  net: money(net),
});

const socialLine = (employee: string, employer: string, wage: string) => ({
  deductionCode: 'SSC',
  amount: money(employee),
  detail: {
    statutory: {
      warnings: [],
      contributionWageMinor: wage,
      employeeRateBasisPoints: 750,
      employerRateBasisPoints: 1425,
      employerContributionMinor: employer,
    },
  },
});

const request: ReportRequest = {
  language: 'en',
  t: translator('en'),
  from: '2026-12-07',
  to: '2026-12-07',
  runId: RUN,
  today: '2026-12-07',
};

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
  answers.set(`/payroll/runs/${RUN}`, {
    payrollRunId: RUN,
    payrollPeriodId: 'p1',
    payrollGroupId: 'g1',
    runSequence: 1,
    status: 'finalized',
  });
  answers.set('/payroll/periods', {
    items: [
      {
        payrollPeriodId: 'p1',
        code: '2026-11',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
      },
    ],
  });
  answers.set(`/payroll/runs/${RUN}/results`, {
    items: [
      result('r1', 'e1', '1000000', '75000', '925000'),
      result('r2', 'e2', '650333', '48775', '601558'),
    ],
  });
  answers.set('/employments', { items: [] });
  answers.set('/payroll/results/r1/earnings', {
    items: [{ componentCode: 'BASIC', amount: money('1000000') }],
  });
  answers.set('/payroll/results/r2/earnings', {
    items: [
      { componentCode: 'BASIC', amount: money('600000') },
      { componentCode: 'HOUSING', amount: money('50333') },
    ],
  });
  answers.set('/payroll/results/r1/deductions', {
    items: [socialLine('75000', '142500', '1000000')],
  });
  answers.set('/payroll/results/r2/deductions', {
    items: [socialLine('48775', '92673', '650333')],
  });
  bundle(RUN);
});

afterEach(() => {
  answers.clear();
  refusedPaths.length = 0;
});

describe('the payroll summary', () => {
  it('adds every pay item and the totals exactly', async () => {
    const [people, totals] = await payrollSummary(request);
    expect(people?.rows).toHaveLength(2);
    expect(totals?.rows).toEqual([
      ['BASIC', '1600.000'],
      ['HOUSING', '50.333'],
      ['Gross pay', '1650.333'],
      ['SSC', '123.775'],
      ['Total deductions', '123.775'],
      ['Net pay', '1526.558'],
    ]);
  });

  it('is refused, not emptied, for a reader the API refuses', async () => {
    refusedPaths.push('/payroll/runs');
    await expect(payrollSummary(request)).rejects.toBeInstanceOf(ReportRefused);
  });
});

describe('the social security report', () => {
  it('shows each share and the totals to the fils', async () => {
    const [people, totals] = await socialSecurity(request);
    expect(people?.rows[0]?.slice(-8)).toEqual([
      'JOD',
      '1000.000',
      0.075,
      '75.000',
      0.1425,
      '142.500',
      '217.500',
      '',
    ]);
    expect(totals?.rows).toEqual([
      ['Employee share', '123.775'],
      ['Company share', '235.173'],
      ['Total', '358.948'],
    ]);
  });
});
