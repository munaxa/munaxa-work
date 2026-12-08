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
  monthOf,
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

/**
 * One employee's withholding in one currency over the results counted. Never added across
 * currencies: a result is per employment *and* currency, and a dinar and a dollar do not sum
 * (security review L-1). `months` holds the distinct months paid, so two runs in one month (a
 * correction) or a second currency count once.
 */
interface Withheld {
  readonly employmentId: string;
  readonly currencyCode: string;
  readonly exponent: number;
  readonly gross: bigint;
  readonly socialSecurity: bigint;
  readonly incomeTax: bigint;
  readonly nationalContribution: bigint;
  readonly months: ReadonlySet<string>;
}

interface Counted {
  readonly result: PayrollResultView;
  readonly deductions: readonly DeductionLineView[];
  /** The month the result's period ends in, for the yearly list. */
  readonly month?: string;
}

const keyOf = (result: PayrollResultView): string =>
  `${result.employmentId}|${result.currencyCode}`;

const NOTHING = {
  gross: 0n,
  socialSecurity: 0n,
  incomeTax: 0n,
  nationalContribution: 0n,
  months: new Set<string>(),
};

const plus = (
  before: Pick<Withheld, keyof typeof NOTHING>,
  { result, deductions, month }: Counted,
): Withheld => ({
  employmentId: result.employmentId,
  currencyCode: result.currencyCode,
  exponent: result.currencyExponent,
  gross: before.gross + BigInt(result.gross.amountMinor),
  socialSecurity: before.socialSecurity + sumLines(deductions, isEmployeeSocialSecurity),
  incomeTax: before.incomeTax + sumLines(deductions, isIncomeTax),
  nationalContribution: before.nationalContribution + sumLines(deductions, isNationalContribution),
  months: month === undefined ? before.months : new Set([...before.months, month]),
});

/** Adds every counted result up per employee and currency, in the order they first appear. */
export const withheldByEmployee = (counted: readonly Counted[]): Withheld[] => {
  const by = new Map<string, Withheld>();
  for (const one of counted) {
    by.set(keyOf(one.result), plus(by.get(keyOf(one.result)) ?? NOTHING, one));
  }
  return [...by.values()];
};

const withheldColumns = (t: Translate, exponent: number, withMonths: boolean): Column[] => {
  const money = (key: string) => moneyColumn(t(`admin.reports.column.${key}`), exponent);
  return [
    ...personColumns(t),
    { header: t('admin.reports.column.currency'), width: 9 },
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
  withMonths: boolean,
): CellValue[] => [
  ...personCells(employee, w.employmentId),
  w.currencyCode,
  ...(withMonths ? [w.months.size] : []),
  fromMinor(w.gross, w.exponent),
  fromMinor(w.socialSecurity, w.exponent),
  fromMinor(w.incomeTax, w.exponent),
  fromMinor(w.nationalContribution, w.exponent),
  fromMinor(w.incomeTax + w.nationalContribution, w.exponent),
];

/** The totals, one block per currency; the currency is named on each line when there are more. */
const withheldTotals = (t: Translate, all: readonly Withheld[]): CellValue[][] => {
  const currencies = [...new Set(all.map((w) => w.currencyCode))].sort();
  return currencies.flatMap((currency) => {
    const mine = all.filter((w) => w.currencyCode === currency);
    const exponent = mine[0]?.exponent ?? 3;
    const named = (key: string) =>
      currencies.length > 1
        ? `${t(`admin.reports.column.${key}`)} (${currency})`
        : t(`admin.reports.column.${key}`);
    const sum = (pick: (w: Withheld) => bigint) =>
      fromMinor(
        mine.reduce((total, w) => total + pick(w), 0n),
        exponent,
      );
    return [
      [named('gross'), sum((w) => w.gross)],
      [named('employeeShare'), sum((w) => w.socialSecurity)],
      [named('incomeTax'), sum((w) => w.incomeTax)],
      [named('nationalContribution'), sum((w) => w.nationalContribution)],
      [named('totalWithheld'), sum((w) => w.incomeTax + w.nationalContribution)],
    ];
  });
};

const peopleOf = (t: Translate, all: readonly Withheld[]): string =>
  `${t('admin.reports.measure.people')}: ${String(new Set(all.map((w) => w.employmentId)).size)}`;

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
      rows: all.map((w) => withheldRow(facts.workforce.byEmployment.get(w.employmentId), w, false)),
    },
    {
      name: sheetTitle(t, 'totals'),
      heading: runHeading(request, facts, subTitle(t, 'tax-withholding', 'totals'), [
        peopleOf(t, all),
      ]),
      columns: totalsColumns(t, exponent),
      rows: withheldTotals(t, all),
    },
  ];
};

// Yearly: the tax withheld over the chosen dates, per employee --------------------------------------

export const taxYear = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const history = await loadPayHistory(request);
  const exponent = history.paid[0]?.result.currencyExponent ?? 3;
  const all = withheldByEmployee(
    history.paid.map((paid) => ({ ...paid, month: monthOf(paid.period) })),
  ).filter(anything);
  const numberOf = (w: Withheld) =>
    history.workforce.byEmployment.get(w.employmentId)?.number ?? w.employmentId;
  all.sort(
    (a, b) =>
      numberOf(a).localeCompare(numberOf(b)) || a.currencyCode.localeCompare(b.currencyCode),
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
        withheldRow(history.workforce.byEmployment.get(w.employmentId), w, true),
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
      rows: withheldTotals(t, all),
    },
  ];
};
