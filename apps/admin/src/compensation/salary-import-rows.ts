import { excelDate, type SheetRows } from '../attendance/sheet-read';
import { minorUnits } from '../payroll/currency';

/**
 * Reading a filled salary template (owner test 20 Dec 2026: "creat download template to fill then
 * import"): employee number, pay item name, amount, starts on. Each row is checked and named;
 * nothing is guessed. A row that cannot be read is listed with its sheet row number and why.
 */

export interface SalaryRow {
  readonly row: number;
  readonly employmentId: string;
  readonly who: string;
  readonly componentId: string;
  readonly item: string;
  readonly amountMinor: string;
  readonly amount: string;
  readonly effectiveFrom: string;
}

export interface SalaryProblem {
  readonly row: number;
  /** An `admin.salaryImport.problem.*` key. */
  readonly problem: string;
}

export interface Lookups {
  /** Employee number, lower case, to employment and its label. */
  readonly people: ReadonlyMap<string, { readonly employmentId: string; readonly who: string }>;
  /** Pay item name in either language (or its code), lower case, to the item. */
  readonly items: ReadonlyMap<string, { readonly componentId: string; readonly name: string }>;
  readonly currency: string;
}

const HEADER = new Set(['employee number', 'الرقم الوظيفي']);

const key = (value: string | undefined): string => (value ?? '').trim().toLowerCase();

const readRow = (
  cells: readonly string[],
  row: number,
  lookups: Lookups,
): SalaryRow | SalaryProblem => {
  const person = lookups.people.get(key(cells[0]));
  if (person === undefined) return { row, problem: 'unknownPerson' };
  const item = lookups.items.get(key(cells[1]));
  if (item === undefined) return { row, problem: 'unknownItem' };
  const amount = (cells[2] ?? '').trim().replace(/,/gu, '');
  const amountMinor = minorUnits(amount, lookups.currency);
  if (amountMinor === undefined || amountMinor === '0') return { row, problem: 'badAmount' };
  const effectiveFrom = excelDate((cells[3] ?? '').trim());
  if (effectiveFrom === undefined) return { row, problem: 'badDate' };
  return {
    row,
    employmentId: person.employmentId,
    who: person.who,
    componentId: item.componentId,
    item: item.name,
    amountMinor,
    amount,
    effectiveFrom,
  };
};

/** The rows of a filled template; undefined when the sheet is not one. */
export const salaryRowsOf = (
  sheet: SheetRows,
  lookups: Lookups,
):
  | { readonly rows: readonly SalaryRow[]; readonly problems: readonly SalaryProblem[] }
  | undefined => {
  const header = sheet.findIndex((cells) => HEADER.has(key(cells[0])));
  if (header < 0) return undefined;
  const rows: SalaryRow[] = [];
  const problems: SalaryProblem[] = [];
  sheet.slice(header + 1).forEach((cells, index) => {
    if (cells.every((cell) => cell.trim() === '')) return;
    const found = readRow(cells, header + index + 2, lookups);
    if ('problem' in found) problems.push(found);
    else rows.push(found);
  });
  return { rows, problems };
};
