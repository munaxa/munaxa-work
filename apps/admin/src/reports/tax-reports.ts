import type { DeductionLineView, PayrollResultView } from '@work/payroll/contracts';

import {
  fromMinor,
  headingOf,
  personCells,
  personColumns,
  reportTitle,
  sheetTitle,
  subTitle,
} from './cells';
import type { Translate } from '../shell/locale';
import {
  isEmployeeSocialSecurity,
  isIncomeTax,
  isNationalContribution,
  loadPayHistory,
  sumLines,
} from './pay-history';
import { loadRun, moneyColumn, runHeading, totalsColumns } from './pay-reports';
import type { ReportRequest } from './request';
import type { Employee } from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * The income tax lists an employer keeps for the Income and Sales Tax Department (owner pick,
 * 8 Dec 2026): the tax withheld in one pay run, and the tax withheld over a year per employee.
 *
 * These are **working lists**, not the department's own forms. Munaxa does not copy the layout of
 * the ISTD e-services forms, which we could not read from an official source; each file says so,
 * and the accountant types or uploads the figures into the department's own system. National ID
 * numbers are deliberately **not** in these files: Work never puts identifier values into a bulk
 * download (People's export is narrower than a profile for the same reason), and the department's
 * system already holds each employee's number.
 */

/** One employee's withholding over the results counted. */
interface Withheld {
  readonly employmentId: string;
  readonly gross: bigint;
  readonly socialSecurity: bigint;
  readonly incomeTax: bigint;
  readonly nationalContribution: bigint;
  readonly months: number;
}

interface Counted {
  readonly result: PayrollResultView;
  readonly deductions: readonly DeductionLineView[];
}

const NOTHING: Omit<Withheld, 'employmentId'> = {
  gross: 0n,
  socialSecurity: 0n,
  incomeTax: 0n,
  nationalContribution: 0n,
  months: 0,
};

const plus = (
  before: Omit<Withheld, 'employmentId'>,
  { result, deductions }: Counted,
): Withheld => ({
  employmentId: result.employmentId,
  gross: before.gross + BigInt(result.gross.amountMinor),
  socialSecurity: before.socialSecurity + sumLines(deductions, isEmployeeSocialSecurity),
  incomeTax: before.incomeTax + sumLines(deductions, isIncomeTax),
  nationalContribution: before.nationalContribution + sumLines(deductions, isNationalContribution),
  months: before.months + 1,
});

/** Adds every counted result up per employee, in the order the employees first appear. */
export const withheldByEmployee = (counted: readonly Counted[]): Withheld[] => {
  const by = new Map<string, Withheld>();
  for (const one of counted) {
    by.set(one.result.employmentId, plus(by.get(one.result.employmentId) ?? NOTHING, one));
  }
  return [...by.values()];
};

const withheldColumns = (t: Translate, exponent: number, withMonths: boolean): Column[] => {
  const money = (key: string) => moneyColumn(t(`admin.reports.column.${key}`), exponent);
  return [
    ...personColumns(t),
    ...(withMonths
      ? [{ header: t('admin.reports.column.payMonths'), kind: 'integer' } as Column]
      : []),
    money('gross'),
    money('employeeShare'),
    money('incomeTax'),
    money('nationalContribution'),
    money('totalWithheld'),
  ];
};

const withheldRow = (
  employee: Employee | undefined,
  w: Withheld,
  exponent: number,
  withMonths: boolean,
): CellValue[] => [
  ...personCells(employee, w.employmentId),
  ...(withMonths ? [w.months] : []),
  fromMinor(w.gross, exponent),
  fromMinor(w.socialSecurity, exponent),
  fromMinor(w.incomeTax, exponent),
  fromMinor(w.nationalContribution, exponent),
  fromMinor(w.incomeTax + w.nationalContribution, exponent),
];

const withheldTotals = (
  t: Translate,
  all: readonly Withheld[],
  exponent: number,
): CellValue[][] => {
  const sum = (pick: (w: Withheld) => bigint) =>
    fromMinor(
      all.reduce((total, w) => total + pick(w), 0n),
      exponent,
    );
  return [
    [t('admin.reports.column.gross'), sum((w) => w.gross)],
    [t('admin.reports.column.employeeShare'), sum((w) => w.socialSecurity)],
    [t('admin.reports.column.incomeTax'), sum((w) => w.incomeTax)],
    [t('admin.reports.column.nationalContribution'), sum((w) => w.nationalContribution)],
    [t('admin.reports.column.totalWithheld'), sum((w) => w.incomeTax + w.nationalContribution)],
  ];
};

const peopleOf = (t: Translate, all: readonly Withheld[]): string =>
  `${t('admin.reports.measure.people')}: ${String(all.length)}`;

/** Only people something was withheld from, or who were paid: an empty row helps nobody. */
const anything = (w: Withheld): boolean =>
  w.gross !== 0n || w.incomeTax !== 0n || w.nationalContribution !== 0n;

// Monthly: the tax withheld in one pay run ---------------------------------------------------------

export const taxWithholding = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const facts = await loadRun(request, false);
  const exponent = facts.results[0]?.currencyExponent ?? 3;
  const counted = facts.results.map((result) => ({
    result,
    deductions: facts.deductions.get(result.payrollResultId) ?? [],
  }));
  const all = withheldByEmployee(counted).filter(anything);
  const note = t('admin.reports.heading.taxListNote');
  return [
    {
      name: sheetTitle(t, 'incomeTax'),
      heading: runHeading(request, facts, reportTitle(t, 'tax-withholding'), [note]),
      columns: withheldColumns(t, exponent, false),
      rows: all.map((w) =>
        withheldRow(facts.workforce.byEmployment.get(w.employmentId), w, exponent, false),
      ),
    },
    {
      name: sheetTitle(t, 'totals'),
      heading: runHeading(request, facts, subTitle(t, 'tax-withholding', 'totals'), [
        peopleOf(t, all),
      ]),
      columns: totalsColumns(t, exponent),
      rows: withheldTotals(t, all, exponent),
    },
  ];
};

// Yearly: the tax withheld over the chosen dates, per employee --------------------------------------

export const taxYear = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const history = await loadPayHistory(request);
  const exponent = history.paid[0]?.result.currencyExponent ?? 3;
  const all = withheldByEmployee(history.paid).filter(anything);
  all.sort((a, b) =>
    (history.workforce.byEmployment.get(a.employmentId)?.number ?? a.employmentId).localeCompare(
      history.workforce.byEmployment.get(b.employmentId)?.number ?? b.employmentId,
    ),
  );
  const notes = [
    t('admin.reports.heading.finalizedOnly'),
    t('admin.reports.heading.taxListNote'),
    ...(history.cut ? [t('admin.reports.heading.cut')] : []),
  ];
  const runs = `${t('admin.reports.measure.payRuns')}: ${String(history.runs.length)}`;
  return [
    {
      name: sheetTitle(t, 'incomeTax'),
      heading: headingOf(request, reportTitle(t, 'tax-year'), { notes }),
      columns: withheldColumns(t, exponent, true),
      rows: all.map((w) =>
        withheldRow(history.workforce.byEmployment.get(w.employmentId), w, exponent, true),
      ),
    },
    {
      name: sheetTitle(t, 'totals'),
      heading: [
        ...headingOf(request, subTitle(t, 'tax-year', 'totals'), { notes }),
        runs,
        peopleOf(t, all),
      ],
      columns: totalsColumns(t, exponent),
      rows: withheldTotals(t, all, exponent),
    },
  ];
};
