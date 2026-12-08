import { fromMinor, headingOf, reportTitle, sheetTitle, subTitle } from './cells';
import type { Translate } from '../shell/locale';
import { employerShareOf, loadPayHistory, monthOf, type PaidResult } from './pay-history';
import { moneyColumn } from './pay-reports';
import type { ReportRequest } from './request';
import { inScope, type Workforce } from './sources';
import type { CellValue, Column, Sheet } from './xlsx';

/**
 * Payroll cost by department over months (owner pick, 8 Dec 2026).
 *
 * The cost of an employee in a month is their gross pay plus the employer's social security share,
 * the two things the company pays on top of nothing else in Work today. Only finalized runs count
 * (see `loadPayHistory`). Each person is placed in the department they belong to on the last day
 * of the chosen dates, which is what the file says, because Work keeps no department on a pay
 * result: a person who moved department mid-year shows all their months under the new one.
 *
 * Two sheets. **By month**: one row per department and month, with people, gross, employer share
 * and cost, which a pivot table takes as it is. **Months side by side**: one row per department and
 * one column per month of cost, with a total row and column.
 */

interface Cell {
  readonly department: string;
  readonly month: string;
  readonly people: Set<string>;
  gross: bigint;
  employer: bigint;
}

const departmentOf = (t: Translate, workforce: Workforce, employmentId: string): string =>
  workforce.byEmployment.get(employmentId)?.department ?? t('admin.reports.value.noDepartment');

const inChosen = (workforce: Workforce, paid: PaidResult): boolean =>
  workforce.scope === undefined ||
  inScope(workforce, workforce.byEmployment.get(paid.result.employmentId));

/** Adds the paid results up per department and month. */
export const costCells = (
  t: Translate,
  workforce: Workforce,
  paid: readonly PaidResult[],
): Cell[] => {
  const cells = new Map<string, Cell>();
  for (const one of paid.filter((p) => inChosen(workforce, p))) {
    const department = departmentOf(t, workforce, one.result.employmentId);
    const month = monthOf(one.period);
    const key = `${department}\u0000${month}`;
    const cell = cells.get(key) ?? {
      department,
      month,
      people: new Set(),
      gross: 0n,
      employer: 0n,
    };
    cell.people.add(one.result.employmentId);
    cell.gross += BigInt(one.result.gross.amountMinor);
    cell.employer += employerShareOf(one.deductions);
    cells.set(key, cell);
  }
  return [...cells.values()].sort(
    (a, b) => a.department.localeCompare(b.department) || a.month.localeCompare(b.month),
  );
};

const byMonthColumns = (t: Translate, exponent: number): Column[] => [
  { header: t('admin.reports.column.department'), width: 26 },
  { header: t('admin.reports.column.month'), width: 10 },
  { header: t('admin.reports.measure.people'), kind: 'integer' },
  moneyColumn(t('admin.reports.column.gross'), exponent),
  moneyColumn(t('admin.reports.column.employerShare'), exponent),
  moneyColumn(t('admin.reports.column.cost'), exponent),
];

const byMonthRows = (cells: readonly Cell[], exponent: number): CellValue[][] =>
  cells.map((c) => [
    c.department,
    c.month,
    c.people.size,
    fromMinor(c.gross, exponent),
    fromMinor(c.employer, exponent),
    fromMinor(c.gross + c.employer, exponent),
  ]);

/** One row per department, one column of cost per month, totals on the right and at the bottom. */
const sideBySide = (
  t: Translate,
  cells: readonly Cell[],
  exponent: number,
): { readonly columns: Column[]; readonly rows: CellValue[][] } => {
  const months = [...new Set(cells.map((c) => c.month))].sort();
  const departments = [...new Set(cells.map((c) => c.department))];
  const costOf = (department: string | undefined, month: string | undefined) =>
    cells
      .filter(
        (c) =>
          (department === undefined || c.department === department) &&
          (month === undefined || c.month === month),
      )
      .reduce((sum, c) => sum + c.gross + c.employer, 0n);
  const row = (label: string, department: string | undefined): CellValue[] => [
    label,
    ...months.map((month) => fromMinor(costOf(department, month), exponent)),
    fromMinor(costOf(department, undefined), exponent),
  ];
  return {
    columns: [
      { header: t('admin.reports.column.department'), width: 26 },
      ...months.map((month) => moneyColumn(month, exponent)),
      moneyColumn(t('admin.reports.column.total'), exponent),
    ],
    rows: [
      ...departments.map((department) => row(department, department)),
      row(t('admin.reports.column.total'), undefined),
    ],
  };
};

export const payrollCost = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const history = await loadPayHistory(request);
  const exponent = history.paid[0]?.result.currencyExponent ?? 3;
  const cells = costCells(t, history.workforce, history.paid);
  const notes = [
    t('admin.reports.heading.finalizedOnly'),
    t('admin.reports.heading.costNote'),
    ...(history.cut ? [t('admin.reports.heading.cut')] : []),
  ];
  const wide = sideBySide(t, cells, exponent);
  return [
    {
      name: sheetTitle(t, 'byMonth'),
      heading: headingOf(request, reportTitle(t, 'payroll-cost'), {
        workforce: history.workforce,
        notes,
      }),
      columns: byMonthColumns(t, exponent),
      rows: byMonthRows(cells, exponent),
    },
    {
      name: sheetTitle(t, 'monthsSideBySide'),
      heading: headingOf(request, subTitle(t, 'payroll-cost', 'monthsSideBySide'), {
        workforce: history.workforce,
        notes,
      }),
      columns: wide.columns,
      rows: wide.rows,
    },
  ];
};
