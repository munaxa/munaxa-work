import type {
  DeductionLineView,
  PayrollPeriodView,
  PayrollResultView,
  PayrollRunView,
} from '@work/payroll/contracts';

import { sumMinor } from './cells';
import type { ReportRequest } from './request';
import { allPages, inBatches, workforceFor, type Pages, type Workforce } from './sources';

/**
 * The pay a company actually paid over a period, for the reports that add up several months
 * (owner pick, 8 Dec 2026: the yearly tax list and payroll cost by department).
 *
 * **Which runs count.** Only runs that are `finalized` and whose pay period *ends* inside the
 * chosen dates. A run that was reversed has status `reversed` and is left out, so money that was
 * undone is never counted; its correcting run is finalized in its own right and is counted.
 * Draft, calculated and approved runs are not money paid yet and are left out too.
 */

export interface PaidResult {
  readonly result: PayrollResultView;
  readonly period: PayrollPeriodView;
  readonly deductions: readonly DeductionLineView[];
}

export interface PayHistory {
  readonly runs: readonly PayrollRunView[];
  readonly paid: readonly PaidResult[];
  readonly workforce: Workforce;
  readonly cut: boolean;
}

/** The finalized runs whose pay period ends between `from` and `to`, with their periods. */
const runsIn = (
  runs: readonly PayrollRunView[],
  periods: ReadonlyMap<string, PayrollPeriodView>,
  from: string,
  to: string,
): { readonly run: PayrollRunView; readonly period: PayrollPeriodView }[] =>
  runs.flatMap((run) => {
    const period = periods.get(run.payrollPeriodId);
    if (run.status !== 'finalized' || period === undefined) return [];
    const end = period.periodEnd.slice(0, 10);
    return end >= from && end <= to ? [{ run, period }] : [];
  });

/** One page item of `GET /payroll/runs/:id/deductions`: a result and its deduction lines. */
export interface ResultWithDeductions {
  readonly result: PayrollResultView;
  readonly deductions: readonly DeductionLineView[];
}

/**
 * A run's results with their deduction lines, 200 at a time: one request per page instead of one
 * per person, so a year of runs stays well inside the API's rate limit (security review L-2).
 */
export const resultsWithDeductions = (
  runId: string,
): Promise<Pages<ResultWithDeductions> | undefined> =>
  allPages<ResultWithDeductions>(`/payroll/runs/${encodeURIComponent(runId)}/deductions`, {
    size: 200,
  });

export const loadPayHistory = async (request: ReportRequest): Promise<PayHistory> => {
  const [runs, periods, workforce] = await Promise.all([
    allPages<PayrollRunView>('/payroll/runs', { size: 100 }),
    allPages<PayrollPeriodView>('/payroll/periods', { size: 200 }),
    workforceFor(request, request.to),
  ]);
  const byId = new Map((periods?.items ?? []).map((p) => [p.payrollPeriodId, p]));
  const chosen = runsIn(runs?.items ?? [], byId, request.from, request.to);
  const lists = await inBatches(chosen, 3, (c) => resultsWithDeductions(c.run.payrollRunId));
  return {
    runs: chosen.map((c) => c.run),
    paid: chosen.flatMap((c, i) =>
      (lists[i]?.items ?? [])
        .filter(
          (item) =>
            request.employmentId === undefined || item.result.employmentId === request.employmentId,
        )
        .map((item) => ({ ...item, period: c.period })),
    ),
    workforce,
    cut: [runs, periods, ...lists, workforce].some((read) => read?.cut === true),
  };
};

// What a deduction line is ----------------------------------------------------------------------

/** Jordan's deduction codes (country pack): the fallback for lines booked before `liabilityKind`. */
const INCOME_TAX = 'jo-income-tax';
const NATIONAL_CONTRIBUTION = 'jo-national-contribution';

export const isNationalContribution = (line: DeductionLineView): boolean =>
  line.deductionCode === NATIONAL_CONTRIBUTION;

/** Income tax withheld, without the national contribution. */
export const isIncomeTax = (line: DeductionLineView): boolean =>
  !isNationalContribution(line) &&
  (line.deductionCode === INCOME_TAX || line.detail.statutory?.liabilityKind === 'income_tax');

export const isEmployeeSocialSecurity = (line: DeductionLineView): boolean =>
  line.detail.statutory?.liabilityKind === 'social_security' ||
  line.detail.statutory?.employerRateBasisPoints !== undefined ||
  line.detail.statutory?.employerContributionMinor !== undefined;

/** The sum of the lines that match, in minor units. */
export const sumLines = (
  lines: readonly DeductionLineView[],
  match: (line: DeductionLineView) => boolean,
): bigint => sumMinor(lines.filter(match).map((line) => line.amount.amountMinor));

/** The employer's social security share recorded on the lines. */
export const employerShareOf = (lines: readonly DeductionLineView[]): bigint =>
  sumMinor(
    lines
      .filter(isEmployeeSocialSecurity)
      .map((line) => line.detail.statutory?.employerContributionMinor),
  );

/** The company's provident fund share recorded on the lines (ADR-0100). */
export const employerProvidentOf = (lines: readonly DeductionLineView[]): bigint =>
  sumMinor(lines.map((line) => line.detail.provident?.employerContributionMinor));

/** Everything the company pays on top of gross: its social security and provident fund shares. */
export const employerCostOf = (lines: readonly DeductionLineView[]): bigint =>
  employerShareOf(lines) + employerProvidentOf(lines);

/** The month a pay period belongs to: the month its last day falls in (`2026-11`). */
export const monthOf = (period: PayrollPeriodView): string => period.periodEnd.slice(0, 7);
