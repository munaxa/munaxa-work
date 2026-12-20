import { instantAt } from './punch-time';
import { excelDate, excelTime, type SheetRows } from './sheet-read';

/**
 * Turning a filled template into what Attendance's own endpoints take (owner pick 10 Dec 2026,
 * "Both"): punches for the punch import, and one rota day per row for the rota.
 *
 * Every row is checked here first and a row that cannot be read is named with its sheet row number
 * and why, so HR can fix the file and import it again. Nothing is guessed: an employee number that
 * matches nobody, a date that is not a date, a shift code the company has not defined, all refuse
 * the row. A re-run of the same punches is skipped by Attendance, because each row carries its own
 * reference.
 */

export interface RowProblem {
  /** The row as Excel numbers it, from 1. */
  readonly row: number;
  /** An `admin.attendanceImport.problem.*` key. */
  readonly problem: string;
}

export interface PunchRow {
  readonly employmentId: string;
  readonly kind: 'clock_in' | 'clock_out' | 'break_start' | 'break_end';
  readonly reportedAt: Date;
  readonly sourceReference: string;
}

export interface RotaRow {
  readonly row: number;
  readonly employmentId: string;
  readonly onDate: string;
  readonly kind: 'shift' | 'rest' | 'holiday' | 'off_site';
  readonly shiftId?: string;
}

const HEADER_WORDS = new Set(['employee number', 'الرقم الوظيفي']);

/** Where the table starts: the row after the one whose first cell names the employee number. */
export const bodyStart = (rows: SheetRows): number | undefined => {
  const header = rows.findIndex((row) => HEADER_WORDS.has((row[0] ?? '').trim().toLowerCase()));
  return header < 0 ? undefined : header + 1;
};

const PUNCH_KINDS: Readonly<Record<string, PunchRow['kind']>> = {
  in: 'clock_in',
  'clock in': 'clock_in',
  دخول: 'clock_in',
  out: 'clock_out',
  'clock out': 'clock_out',
  خروج: 'clock_out',
  'break start': 'break_start',
  'بداية استراحة': 'break_start',
  'break end': 'break_end',
  'نهاية استراحة': 'break_end',
};

const ROTA_KINDS: Readonly<Record<string, RotaRow['kind']>> = {
  rest: 'rest',
  'rest day': 'rest',
  راحة: 'rest',
  holiday: 'holiday',
  عطلة: 'holiday',
  'off site': 'off_site',
  off_site: 'off_site',
  'خارج الموقع': 'off_site',
  // The month grid's word for a day off (owner's roster file, 20 Dec 2026).
  off: 'rest',
  'day off': 'rest',
};

const blank = (row: readonly string[]): boolean => row.every((cell) => cell.trim() === '');

const key = (value: string | undefined): string => (value ?? '').trim().toLowerCase();

interface Parsed<TRow> {
  readonly rows: readonly TRow[];
  readonly problems: readonly RowProblem[];
}

const eachBodyRow = <TRow>(
  sheet: SheetRows,
  read: (cells: readonly string[], row: number) => TRow | string,
): Parsed<TRow> | undefined => {
  const start = bodyStart(sheet);
  if (start === undefined) return undefined;
  const rows: TRow[] = [];
  const problems: RowProblem[] = [];
  sheet.slice(start).forEach((cells, index) => {
    if (blank(cells)) return;
    const row = start + index + 1;
    const found = read(cells, row);
    if (typeof found === 'string') problems.push({ row, problem: found });
    else rows.push(found);
  });
  return { rows, problems };
};

/** The punches of a filled punch template; undefined when it is not one. */
export const punchRowsOf = (
  sheet: SheetRows,
  people: ReadonlyMap<string, string>,
  zone: string,
): Parsed<PunchRow> | undefined =>
  eachBodyRow(sheet, (cells) => {
    const employmentId = people.get(key(cells[0]));
    if (employmentId === undefined) return 'unknownPerson';
    const date = excelDate(cells[1] ?? '');
    const time = excelTime(cells[2] ?? '');
    const at = date === undefined || time === undefined ? undefined : instantAt(date, time, zone);
    if (at === undefined) return 'badDateTime';
    const kind = PUNCH_KINDS[key(cells[3])];
    if (kind === undefined) return 'badPunchKind';
    return {
      employmentId,
      kind,
      reportedAt: at,
      sourceReference: `sheet:${employmentId}:${at.toISOString()}:${kind}`,
    };
  });

/** The rota days of a filled rota template; undefined when it is not one. */
export const rotaRowsOf = (
  sheet: SheetRows,
  people: ReadonlyMap<string, string>,
  shifts: ReadonlyMap<string, string>,
): Parsed<RotaRow> | undefined =>
  eachBodyRow(sheet, (cells, row) => {
    const employmentId = people.get(key(cells[0]));
    if (employmentId === undefined) return 'unknownPerson';
    const onDate = excelDate(cells[1] ?? '');
    if (onDate === undefined) return 'badDate';
    const shiftId = shifts.get(key(cells[2]));
    if (shiftId !== undefined) return { row, employmentId, onDate, kind: 'shift', shiftId };
    const kind = ROTA_KINDS[key(cells[2])];
    return kind === undefined ? 'unknownShift' : { row, employmentId, onDate, kind };
  });

const MONTHS: Readonly<Record<string, number>> = Object.fromEntries(
  [
    ['jan', 'january', 'يناير', 'كانون الثاني'],
    ['feb', 'february', 'فبراير', 'شباط'],
    ['mar', 'march', 'مارس', 'آذار'],
    ['apr', 'april', 'أبريل', 'نيسان'],
    ['may', 'may', 'مايو', 'أيار'],
    ['jun', 'june', 'يونيو', 'حزيران'],
    ['jul', 'july', 'يوليو', 'تموز'],
    ['aug', 'august', 'أغسطس', 'آب'],
    ['sep', 'september', 'سبتمبر', 'أيلول'],
    ['oct', 'october', 'أكتوبر', 'تشرين الأول'],
    ['nov', 'november', 'نوفمبر', 'تشرين الثاني'],
    ['dec', 'december', 'ديسمبر', 'كانون الأول'],
  ].flatMap((names, index) => names.map((name) => [name, index + 1] as const)),
);

const MONTH_WORDS = new Set(['month', 'الشهر', 'شهر']);
const YEAR_WORDS = new Set(['year', 'السنة', 'سنة']);

const monthOf = (value: string | undefined): number | undefined => {
  const text = key(value);
  const number = Number.parseInt(text, 10);
  if (/^\d{1,2}$/.test(text) && number >= 1 && number <= 12) return number;
  return MONTHS[text] ?? MONTHS[text.slice(0, 3)];
};

const yearOf = (value: string | undefined): number | undefined => {
  const text = key(value);
  return /^\d{4}$/.test(text) ? Number.parseInt(text, 10) : undefined;
};

/** The date of a day of the month, or undefined when the month has no such day (31 November). */
const civilDateOf = (year: number, month: number, day: number): string | undefined => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 ? date.toISOString().slice(0, 10) : undefined;
};

/** One person's days of the month grid; undefined when a cell names no shift we know. */
const gridDays = ({
  row,
  employmentId,
  cells,
  year,
  month,
  dayColumns,
  shifts,
}: {
  readonly row: number;
  readonly employmentId: string;
  readonly cells: readonly string[];
  readonly year: number;
  readonly month: number;
  readonly dayColumns: readonly { readonly column: number; readonly day: number }[];
  readonly shifts: ReadonlyMap<string, string>;
}): RotaRow[] | undefined => {
  const days: RotaRow[] = [];
  for (const { column, day } of dayColumns) {
    const value = key(cells[column]);
    const onDate = civilDateOf(year, month, day);
    if (value === '' || onDate === undefined) continue;
    const shiftId = shifts.get(value);
    const kind = shiftId === undefined ? ROTA_KINDS[value] : 'shift';
    if (kind === undefined) return undefined;
    days.push({ row, employmentId, onDate, kind, ...(shiftId === undefined ? {} : { shiftId }) });
  }
  return days;
};

/**
 * The rota as a month grid (owner's roster file, 20 Dec 2026): one row per employee with their
 * employee number (the "code" column), the month and the year, then one column per day, 1 to 31,
 * each holding a shift's name (Day, Night) or Off. Undefined when the sheet is not such a grid.
 *
 * A row with any cell that names no shift is refused whole, so a half-imported month never happens
 * by accident; the problem names the row, and HR fixes the cell and imports again.
 */
export const gridRotaRowsOf = (
  sheet: SheetRows,
  people: ReadonlyMap<string, string>,
  shifts: ReadonlyMap<string, string>,
): Parsed<RotaRow> | undefined => {
  const header = sheet.findIndex(
    (cells) =>
      cells.some((cell) => MONTH_WORDS.has(key(cell))) &&
      cells.some((cell) => YEAR_WORDS.has(key(cell))) &&
      cells.some((cell) => key(cell) === '1'),
  );
  if (header < 0) return undefined;
  const heading = sheet[header] ?? [];
  const monthColumn = heading.findIndex((cell) => MONTH_WORDS.has(key(cell)));
  const yearColumn = heading.findIndex((cell) => YEAR_WORDS.has(key(cell)));
  const dayColumns = heading.flatMap((cell, column) => {
    const day = /^\d{1,2}$/.test(key(cell)) ? Number.parseInt(key(cell), 10) : 0;
    return day >= 1 && day <= 31 ? [{ column, day }] : [];
  });
  const rows: RotaRow[] = [];
  const problems: RowProblem[] = [];
  sheet.slice(header + 1).forEach((cells, index) => {
    if (blank(cells)) return;
    const row = header + index + 2;
    const employmentId = people.get(key(cells[0]));
    if (employmentId === undefined) return void problems.push({ row, problem: 'unknownPerson' });
    const month = monthOf(cells[monthColumn]);
    const year = yearOf(cells[yearColumn]);
    if (month === undefined || year === undefined) {
      return void problems.push({ row, problem: 'badDate' });
    }
    const days = gridDays({ row, employmentId, cells, year, month, dayColumns, shifts });
    if (days === undefined) return void problems.push({ row, problem: 'unknownShift' });
    rows.push(...days);
  });
  return { rows, problems };
};
