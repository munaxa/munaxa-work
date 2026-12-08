import type { Transaction } from '@work/kernel';

import type { ClaimState } from '../domain/leave-claim.js';
import type { LeaveOvertimeView } from '../contracts/views.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * The approved overtime claims a payroll period pays (owner, 8 Dec 2026: "pay the approved
 * overtime but in separate line"), with the kind of day each was worked on.
 *
 * Leave states the facts and prices nothing: minutes from the claim's own start and end, and the
 * kind of day from two sources, never from the weekday. The claim's type, when it is one of the
 * usual ones ("Overtime on a rest day", "on a holiday", "on a working day"), which the manager and
 * HR approved; and the working calendar leave requests are counted against. A day either source
 * calls a rest day or a holiday is one, so the employee is never paid less than the law gives;
 * a day neither can name is `unknown`, and the country pack decides what that means.
 */

/** A generous ceiling for one payroll batch: a year of claims for each person in it. */
const MAX_CLAIMS = 20_000;

/**
 * How far back an approved claim is still published. A claim approved after its own month was
 * paid is owed all the same (Labour Law Art. 59), so Leave states every approved claim of the last
 * twelve months and Payroll leaves out the ones it already paid (security review L-1, 8 Dec 2026).
 */
const LOOKBACK_MONTHS = 12;

/** The first day of the month `months` before the one `isoDate` is in. */
export const monthsBefore = (isoDate: string, months: number): string => {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7)) - 1 - months;
  const start = new Date(Date.UTC(year, month, 1));
  return start.toISOString().slice(0, 10);
};

export const overtimeFor = async (
  dependencies: LeaveDependencies,
  transaction: Transaction,
  employmentIds: readonly string[],
  period: { readonly periodStart: string; readonly periodEnd: string },
): Promise<ReadonlyMap<string, readonly LeaveOvertimeView[]>> => {
  const [claims, types] = await Promise.all([
    dependencies.stores.claims.approvedOvertime(transaction, employmentIds, {
      from: monthsBefore(period.periodStart, LOOKBACK_MONTHS),
      to: period.periodEnd,
      limit: MAX_CLAIMS,
    }),
    dependencies.stores.claims.types(transaction, 'overtime'),
  ]);
  const typeKinds = new Map(
    types.flatMap((type) => {
      const kind = TYPE_DAY_KINDS[type.code];
      return kind === undefined ? [] : [[type.id, kind] as const];
    }),
  );
  const byEmployment = new Map<string, ClaimState[]>();
  for (const claim of claims) {
    byEmployment.set(claim.employmentId, [...(byEmployment.get(claim.employmentId) ?? []), claim]);
  }
  const out = new Map<string, readonly LeaveOvertimeView[]>();
  for (const [employmentId, own] of byEmployment) {
    out.set(employmentId, await withDayKinds(dependencies, employmentId, own, typeKinds));
  }
  return out;
};

const withDayKinds = async (
  dependencies: LeaveDependencies,
  employmentId: string,
  claims: readonly ClaimState[],
  typeKinds: ReadonlyMap<string, string>,
): Promise<readonly LeaveOvertimeView[]> => {
  const dates = claims.map((claim) => claim.workDate).sort();
  const first = dates[0] ?? '';
  const last = dates.at(-1) ?? first;
  const calendar = await dependencies.workingDays.expectedWorkingDays(employmentId, first, last);
  const kinds = new Map(
    calendar.known ? calendar.days.map((day) => [day.onDate, day.dayKind] as const) : [],
  );
  return claims.map((claim) => ({
    claimId: claim.id,
    workDate: claim.workDate,
    minutes: Math.max(0, (claim.endMinute ?? 0) - (claim.startMinute ?? 0)),
    dayKind: dayKindOf(typeKinds.get(claim.claimTypeId), kinds.get(claim.workDate)),
  }));
};

/** The usual claim types (`leave.add-usual-claim-types`) and the day each one states. */
const TYPE_DAY_KINDS: Readonly<Record<string, string>> = {
  'overtime-working-day': 'working',
  'overtime-rest-day': 'rest',
  'overtime-holiday': 'holiday',
};

const RESTING = new Set(['rest', 'holiday']);

/** A rest day or holiday by either source wins; then a working day; otherwise unknown. */
export const dayKindOf = (
  fromType: string | undefined,
  fromCalendar: string | undefined,
): string => {
  if (fromCalendar === 'holiday' || fromType === 'holiday') return 'holiday';
  if (RESTING.has(fromCalendar ?? '') || RESTING.has(fromType ?? '')) return 'rest';
  if (fromType === 'working' || fromCalendar === 'working') return 'working';
  return 'unknown';
};

/** What the reconciliation digest adds for overtime: each claim, so a change is noticed. */
export const overtimeParts = (overtime: readonly LeaveOvertimeView[]): readonly string[] =>
  overtime.map((o) => `ot:${o.claimId}:${o.workDate}:${String(o.minutes)}:${o.dayKind}`);
