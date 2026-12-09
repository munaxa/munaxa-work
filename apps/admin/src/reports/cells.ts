import type { Language, Translate } from '../shell/locale';
import type { ReportRequest } from './request';
import type { Employee, Workforce } from './sources';

/** Helpers every report uses to turn API values into cells and sentences. */

/** A working day in minutes, as Leave counts one (480). */
export const DAY_MINUTES = 480;

/** Minutes as hours, to two decimals. */
export const hours = (minutes: number | undefined): number | undefined =>
  minutes === undefined ? undefined : Math.round((minutes / 60) * 100) / 100;

/** Leave minutes in the unit the leave type is counted in: days (of 480 minutes) or hours. */
export const inUnit = (minutes: number | undefined, unit: string): number | undefined => {
  if (minutes === undefined) return undefined;
  const per = unit === 'hours' ? 60 : DAY_MINUTES;
  return Math.round((minutes / per) * 100) / 100;
};

/**
 * Exact minor units (`"250000"`, exponent 3) as the decimal string an Excel cell takes
 * (`"250.000"`). Done on the string, so no amount is ever rounded through a float.
 */
export const fromMinor = (
  minor: string | bigint | undefined,
  exponent: number,
): string | undefined => {
  if (minor === undefined) return undefined;
  const text = typeof minor === 'bigint' ? minor.toString() : minor.trim();
  if (!/^-?\d+$/u.test(text)) return undefined;
  const negative = text.startsWith('-');
  const digits = (negative ? text.slice(1) : text).padStart(exponent + 1, '0');
  const whole = exponent === 0 ? digits : digits.slice(0, -exponent);
  const fraction = exponent === 0 ? '' : `.${digits.slice(-exponent)}`;
  return `${negative ? '-' : ''}${whole}${fraction}`;
};

/** Adds minor-unit strings exactly. */
export const sumMinor = (values: readonly (string | undefined)[]): bigint =>
  values.reduce<bigint>(
    (sum, value) => (value !== undefined && /^-?\d+$/u.test(value) ? sum + BigInt(value) : sum),
    0n,
  );

/** Basis points as a fraction for a percent cell: 750 → 0.075 (7.5%). */
export const fromBasisPoints = (points: number | undefined): number | undefined =>
  points === undefined ? undefined : points / 10_000;

/** The time of day of an instant, in the company's time zone, as `HH:MM`. */
export const clockTime = (
  value: Date | string | undefined,
  zone = 'Asia/Amman',
): string | undefined => {
  if (value === undefined) return undefined;
  const at = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(at.getTime())) return undefined;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: zone,
    }).format(at);
  } catch {
    return at.toISOString().slice(11, 16);
  }
};

/** The civil date of an instant (`YYYY-MM-DD`), or the date part of a civil date. */
export const civil = (value: Date | string | undefined): string | undefined => {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/u.test(value)) return value.slice(0, 10);
  const at = value instanceof Date ? value : new Date(value);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString().slice(0, 10);
};

/**
 * A code in words: the catalogue's label for it when there is one, otherwise the code made
 * readable (`end_of_contract` → `End of contract`). A company's own codes still read as words.
 */
export const codeLabel = (
  t: Translate,
  group: string,
  code: string | undefined,
): string | undefined => {
  if (code === undefined || code === '') return undefined;
  const key = `admin.reports.codes.${group}.${code}`;
  const found = t(key);
  if (found !== key) return found;
  const words = code.replace(/[._-]+/gu, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The columns that open almost every report: who the row is about. */
export const personColumns = (t: Translate) =>
  [
    { header: t('admin.reports.column.number'), width: 18 },
    { header: t('admin.reports.column.name'), width: 28 },
    { header: t('admin.reports.column.department'), width: 22 },
  ] as const;

export const personCells = (employee: Employee | undefined, employmentId: string): string[] => [
  employee?.number ?? employmentId,
  employee?.name ?? '',
  employee?.department ?? '',
];

/** `dd/mm/yyyy`, how dates are written in the headings. */
export const shortDate = (date: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(date);
  return match === null ? date : `${match[3] ?? ''}/${match[2] ?? ''}/${match[1] ?? ''}`;
};

/**
 * The lines above every table: the report's name, the company and department, the date or period,
 * and when the file was made. "Munaxa" stays in Latin letters in every language (owner rule).
 */
/** Whom the report covers: the one employee, the department, or all departments. */
const whoLine = (request: ReportRequest, workforce: Workforce | undefined): string =>
  request.employeeLabel ??
  workforce?.departmentName ??
  request.t('admin.reports.heading.allDepartments');

export const headingOf = (
  request: ReportRequest,
  title: string,
  {
    workforce,
    period,
    notes = [],
  }: { workforce?: Workforce; period?: string; notes?: readonly string[] } = {},
): string[] => {
  const { t } = request;
  const company = request.company ?? '';
  const department = whoLine(request, workforce);
  const span =
    period ??
    (request.from === request.to
      ? `${t('admin.reports.heading.asOf')} ${shortDate(request.from)}`
      : `${t('admin.reports.heading.from')} ${shortDate(request.from)} ${t('admin.reports.heading.to')} ${shortDate(request.to)}`);
  const made = `${t('admin.reports.heading.made')} ${shortDate(request.today)} · Munaxa Work`;
  return [
    title,
    [company, department].filter((part) => part !== '').join(' · '),
    span,
    made,
    ...(workforce?.cut === true ? [t('admin.reports.heading.cut')] : []),
    ...notes,
  ];
};

export const yesNo = (t: Translate, value: boolean): string =>
  t(value ? 'admin.reports.value.yes' : 'admin.reports.value.no');

export const sheetTitle = (t: Translate, key: string): string => t(`admin.reports.sheet.${key}`);

export const reportTitle = (t: Translate, id: string): string =>
  t(`admin.reports.report.${id}.title`);

export type { Language };

export const subTitle = (t: Translate, report: string, sheet: string): string =>
  `${reportTitle(t, report)} · ${sheetTitle(t, sheet)}`;
