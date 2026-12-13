import type { Language, Translate } from '../shell/locale';
import { byEmployee, type ReportDefinition } from './catalogue';

/**
 * What the reader asked for, checked before anything is read.
 *
 * Dates are civil dates (`YYYY-MM-DD`); a period runs from its first day to its last, both
 * included. A period longer than the report allows, or one that ends before it starts, is refused
 * by name on the Reports page instead of producing a file nobody can open.
 */

export interface ReportRequest {
  readonly language: Language;
  readonly t: Translate;
  /** The snapshot date, or the period's first day. */
  readonly from: string;
  /** The snapshot date again, or the period's last day. */
  readonly to: string;
  readonly unitId?: string;
  /** One employee the reader chose (owner ask, 9 Dec 2026): only their rows. */
  readonly employmentId?: string;
  /** That employee as the heading names them: number and name. */
  readonly employeeLabel?: string;
  readonly runId?: string;
  /** One leave type the reader chose (owner, 13 Dec 2026): only that type's rows. */
  readonly leaveTypeId?: string;
  /** The company, as the session names it, for the title block. */
  readonly company?: string;
  readonly today: string;
}

export type RequestProblem = 'dates' | 'too-long' | 'run';

const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export const isCivilDate = (value: string | undefined): value is string => {
  if (value === undefined || !DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export const isIdentifier = (value: string | undefined): value is string =>
  value !== undefined && UUID.test(value);

/** Whole days from `a` to `b` (`b - a`). */
export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Every date from `from` to `to`, both included. */
export const datesOf = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) out.push(day);
  return out;
};

export interface RawParameters {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly asOf?: string | undefined;
  readonly unit?: string | undefined;
  readonly run?: string | undefined;
  readonly employee?: string | undefined;
  readonly leaveType?: string | undefined;
}

export type Parsed =
  | {
      readonly kind: 'ok';
      readonly from: string;
      readonly to: string;
      readonly unitId?: string;
      readonly employmentId?: string;
      readonly runId?: string;
      readonly leaveTypeId?: string;
    }
  | { readonly kind: 'problem'; readonly problem: RequestProblem };

const parsePeriod = (
  report: ReportDefinition,
  from: string | undefined,
  to: string | undefined,
): { readonly from: string; readonly to: string } | RequestProblem => {
  if (!isCivilDate(from) || !isCivilDate(to) || to < from) return 'dates';
  if (report.maxDays !== undefined && daysBetween(from, to) + 1 > report.maxDays) return 'too-long';
  return { from, to };
};

/** The department and the one employee the reader chose, where the report takes them. */
const whoOf = (
  report: ReportDefinition,
  raw: RawParameters,
): { readonly unitId?: string; readonly employmentId?: string; readonly leaveTypeId?: string } => ({
  ...(report.byDepartment && isIdentifier(raw.unit) ? { unitId: raw.unit } : {}),
  ...(byEmployee(report) && isIdentifier(raw.employee) ? { employmentId: raw.employee } : {}),
  ...(report.byLeaveType === true && isIdentifier(raw.leaveType)
    ? { leaveTypeId: raw.leaveType }
    : {}),
});

export const parseRequest = (
  report: ReportDefinition,
  raw: RawParameters,
  today: string,
): Parsed => {
  const unit = whoOf(report, raw);

  if (report.input === 'asOf') {
    const asOf = isCivilDate(raw.asOf) ? raw.asOf : today;
    return { kind: 'ok', from: asOf, to: asOf, ...unit };
  }
  if (report.input === 'run') {
    return isIdentifier(raw.run)
      ? { kind: 'ok', from: today, to: today, runId: raw.run, ...unit }
      : { kind: 'problem', problem: 'run' };
  }
  const period = parsePeriod(report, report.input === 'ahead' ? today : raw.from, raw.to);
  return typeof period === 'string'
    ? { kind: 'problem', problem: period }
    : { kind: 'ok', ...period, ...unit };
};

/** `report-name-2026-12-07.xlsx`, or with the period: `…-2026-12-01-to-2026-12-31.xlsx`. */
export const fileNameOf = (id: string, from: string, to: string): string =>
  from === to ? `munaxa-${id}-${from}.xlsx` : `munaxa-${id}-${from}-to-${to}.xlsx`;
