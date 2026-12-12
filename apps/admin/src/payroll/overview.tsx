import type { PayrollPeriodView, PayrollRunView } from '@work/payroll/contracts';

import { sumMinor } from '../reports/cells';
import {
  employerProvidentOf,
  employerShareOf,
  isEmployeeSocialSecurity,
  isIncomeTax,
  isNationalContribution,
  resultsWithDeductions,
  sumLines,
  type ResultWithDeductions,
} from '../reports/pay-history';
import type { Language } from './locale';

/**
 * Payroll's Overview (owner pick 9 Dec 2026, "Build all except department filter"): the chosen
 * month's run as tiles, the steps it goes through, the recent runs with their money, quick actions,
 * and what the law takes. Nothing new is asked of the API: the money is the run's own results and
 * deduction lines (`GET /payroll/runs/:id/deductions`, the read the Excel reports use), added up
 * here per currency, and a reader without the salary role simply sees no money.
 */

// Choosing the month ----------------------------------------------------------------------------

/** Periods, newest first. */
const newestFirst = (periods: readonly PayrollPeriodView[]): PayrollPeriodView[] =>
  [...periods].sort((a, b) => b.periodStart.localeCompare(a.periodStart));

/** A period's live run: the newest that was not reversed and is not the record of a reversal. */
export const runOf = (
  runs: readonly PayrollRunView[],
  periodId: string,
): PayrollRunView | undefined =>
  runs
    .filter(
      (run) =>
        run.payrollPeriodId === periodId && run.status !== 'reversed' && run.runKind !== 'reversal',
    )
    .sort((a, b) => b.runSequence - a.runSequence)[0];

/**
 * The period the Overview is about: the one asked for, else the newest that has a run, else the
 * newest open one, else the newest of all.
 */
export const chosenPeriod = (
  periods: readonly PayrollPeriodView[],
  runs: readonly PayrollRunView[],
  requested: string | undefined,
): PayrollPeriodView | undefined => {
  const sorted = newestFirst(periods);
  return (
    sorted.find((period) => period.payrollPeriodId === requested) ??
    sorted.find((period) => runOf(runs, period.payrollPeriodId) !== undefined) ??
    sorted.find((period) => period.status === 'open') ??
    sorted[0]
  );
};

/** The period before and after the chosen one, by start date. */
export const neighbours = (
  periods: readonly PayrollPeriodView[],
  chosen: PayrollPeriodView,
): { readonly before?: PayrollPeriodView; readonly after?: PayrollPeriodView } => {
  const sorted = newestFirst(periods);
  const at = sorted.findIndex((period) => period.payrollPeriodId === chosen.payrollPeriodId);
  const before = sorted[at + 1];
  const after = at > 0 ? sorted[at - 1] : undefined;
  return { ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) };
};

// The money --------------------------------------------------------------------------------------

/** One currency's totals over a run's results, in minor units. */
export interface RunMoney {
  readonly currencyCode: string;
  readonly exponent: number;
  readonly gross: bigint;
  readonly deductions: bigint;
  readonly net: bigint;
  readonly employerSocialSecurity: bigint;
  readonly employerProvident: bigint;
  readonly employeeSocialSecurity: bigint;
  readonly incomeTax: bigint;
  readonly nationalContribution: bigint;
  readonly statutory: boolean;
}

/** A run's results added up per currency (a dinar and a dollar are never added together). */
export const moneyOf = (items: readonly ResultWithDeductions[]): RunMoney[] => {
  const by = new Map<string, ResultWithDeductions[]>();
  for (const item of items) {
    const code = item.result.currencyCode;
    by.set(code, [...(by.get(code) ?? []), item]);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currencyCode, mine]) => {
      const lines = mine.flatMap((item) => item.deductions);
      return {
        currencyCode,
        exponent: mine[0]?.result.currencyExponent ?? 3,
        gross: sumMinor(mine.map((item) => item.result.gross.amountMinor)),
        deductions: sumMinor(mine.map((item) => item.result.totalDeductions.amountMinor)),
        net: sumMinor(mine.map((item) => item.result.net.amountMinor)),
        employerSocialSecurity: employerShareOf(lines),
        employerProvident: employerProvidentOf(lines),
        employeeSocialSecurity: sumLines(lines, isEmployeeSocialSecurity),
        incomeTax: sumLines(lines, isIncomeTax),
        nationalContribution: sumLines(lines, isNationalContribution),
        statutory: lines.some(
          (line) =>
            isEmployeeSocialSecurity(line) || isIncomeTax(line) || isNationalContribution(line),
        ),
      };
    });
};

export interface RunWithMoney {
  readonly run: PayrollRunView;
  readonly period: PayrollPeriodView | undefined;
  /** Undefined when the money could not be read (no salary role), or was cut short. */
  readonly money: readonly RunMoney[] | undefined;
}

const RECENT = 4;

/**
 * The runs the Overview shows, newest period first, each with its money. At most four, and the
 * chosen period's run among them.
 */
export const loadRecentRuns = async (
  runs: readonly PayrollRunView[],
  periods: readonly PayrollPeriodView[],
  chosen: PayrollPeriodView | undefined,
): Promise<RunWithMoney[]> => {
  const byId = new Map(periods.map((period) => [period.payrollPeriodId, period]));
  const live = newestFirst(periods)
    .map((period) => runOf(runs, period.payrollPeriodId))
    .filter((run): run is PayrollRunView => run !== undefined);
  const chosenRun = chosen === undefined ? undefined : runOf(runs, chosen.payrollPeriodId);
  const picked = [
    ...live.slice(0, RECENT),
    ...(chosenRun !== undefined && !live.slice(0, RECENT).includes(chosenRun) ? [chosenRun] : []),
  ];
  return Promise.all(
    picked.map(async (run) => {
      const pages = await resultsWithDeductions(run.payrollRunId).catch(() => undefined);
      return {
        run,
        period: byId.get(run.payrollPeriodId),
        money: pages === undefined || pages.cut ? undefined : moneyOf(pages.items),
      };
    }),
  );
};

/** Minor units as the currency writes them, Latin digits, grouped: `27829500` → `27,829.500`. */
export const formatMinor = (minor: bigint, exponent: number): string => {
  const negative = minor < 0n;
  const digits = (negative ? -minor : minor).toString().padStart(exponent + 1, '0');
  const whole = digits.slice(0, digits.length - exponent).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const part = exponent > 0 ? `.${digits.slice(digits.length - exponent)}` : '';
  return `${negative ? '-' : ''}${whole}${part}`;
};

export const money = (code: string, minor: bigint, exponent: number): string =>
  `${code} ${formatMinor(minor, exponent)}`;

/** The month as words, from the period's last day: `December 2026`. */
export const monthName = (period: PayrollPeriodView, language: Language): string =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${period.periodEnd.slice(0, 10)}T00:00:00Z`));

export const periodHref = (language: Language, period: PayrollPeriodView): string =>
  `/payroll?view=overview&period=${period.payrollPeriodId}&lang=${language}`;

// The month's steps ------------------------------------------------------------------------------

export type StepState = 'done' | 'now' | 'later';

export const STEPS = ['calculate', 'fix', 'approve', 'finalize', 'bank'] as const;
export type Step = (typeof STEPS)[number];

const STEP_OF_STATUS: Readonly<Record<string, number>> = { approved: 3 };

/** Which step a run is on: 0 calculate, 1 fix, 2 approve, 3 finalize, 4 bank, 5 all done. */
const stepIndex = (run: PayrollRunView | undefined): number => {
  if (run === undefined) return 0;
  if (run.status === 'calculated') return run.exceptionCount > 0 ? 1 : 2;
  if (run.status === 'finalized') return run.paymentPreparedAt === undefined ? 4 : 5;
  return STEP_OF_STATUS[run.status] ?? 0;
};

/** Where a run stands on the five steps, from its own status and dates. */
export const stepsOf = (run: PayrollRunView | undefined): Record<Step, StepState> => {
  const index = stepIndex(run);
  return Object.fromEntries(
    STEPS.map((step, i) => [step, i < index ? 'done' : i === index ? 'now' : 'later']),
  ) as Record<Step, StepState>;
};

/** The change in net pay from one month to the next, in percent to one decimal. */
export const changeOf = (now: bigint, before: bigint | undefined): number | undefined =>
  before === undefined || before <= 0n
    ? undefined
    : Number(((now - before) * 10_000n) / before) / 100;
