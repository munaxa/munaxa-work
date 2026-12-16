import type { AttendanceDayState } from '../domain/attendance-day-state.js';
import type { TimeEventState } from '../domain/time-event.js';

import type { OwnRequestAllowance, OwnRequestView } from './own-request-views.js';

/**
 * What an employee sees of their own attendance (`attendance.my-attendance`), and the small
 * helpers that shape it. Device evidence and coordinates are never part of it.
 */

export const OWN_EVENT_KINDS = ['clock_in', 'clock_out', 'break_start', 'break_end'] as const;
export type OwnEventKind = (typeof OWN_EVENT_KINDS)[number];

/**
 * What a clock-in or clock-out was for (owner ask, 6 Dec 2026: "to know what the clock was for").
 * `work` is the ordinary start and end of the day; `hourly_leave` is stepping out on hourly leave
 * and coming back; `overtime` is starting and ending overtime. A break is its own kind
 * (`break_start`, `break_end`), so it carries no purpose. Kept on the event's metadata: pairing and
 * the day's calculation are unchanged, and HR sees the purpose beside each punch.
 */
export const OWN_PUNCH_PURPOSES = ['work', 'hourly_leave', 'overtime'] as const;
export type OwnPunchPurpose = (typeof OWN_PUNCH_PURPOSES)[number];

const definedPurpose = (
  event: Pick<TimeEventState, 'metadata'>,
): { readonly purpose: OwnPunchPurpose } | object => {
  const purpose = purposeOf(event);
  return purpose === undefined ? {} : { purpose };
};

/** The purpose a stored event says, or `undefined` for an ordinary one. */
export const purposeOf = (event: Pick<TimeEventState, 'metadata'>): OwnPunchPurpose | undefined => {
  const value = event.metadata['purpose'];
  return value === 'hourly_leave' || value === 'overtime' ? value : undefined;
};

/** The purpose worth keeping: hourly leave or overtime. Ordinary work is the default, unstored. */
export const specialPurpose = (
  purpose: OwnPunchPurpose | undefined,
): OwnPunchPurpose | undefined => (purpose === 'work' ? undefined : purpose);

/** The answer's purpose field, or nothing for ordinary work. */
export const purposeField = (
  purpose: OwnPunchPurpose | undefined,
): { readonly purpose: OwnPunchPurpose } | object => {
  const kept = specialPurpose(purpose);
  return kept === undefined ? {} : { purpose: kept };
};

/** The event's metadata for a punch's purpose, or nothing for ordinary work. */
export const purposeMetadata = (
  purpose: OwnPunchPurpose | undefined,
): { readonly metadata: Readonly<Record<string, string>> } | object => {
  const kept = specialPurpose(purpose);
  return kept === undefined ? {} : { metadata: { purpose: kept } };
};

/** At most one month of days per read: a phone screen shows a week, a pay period at most. */
export const MAX_OWN_RANGE_DAYS = 31;
const DEFAULT_RANGE_DAYS = 7;
const DAY_MS = 86_400_000;

export interface OwnDayView {
  readonly attendanceDate: string;
  readonly dayKind: string;
  readonly state: string;
  readonly expectedStartAt?: Date;
  readonly expectedEndAt?: Date;
  readonly expectedMinutes: number;
  readonly firstInAt?: Date;
  readonly lastOutAt?: Date;
  readonly workedMinutes: number;
  readonly absenceMinutes: number;
  readonly leaveState: string;
  readonly leaveMinutes: number;
  /**
   * Minutes late past the grace HR set, when the day's calculation found the clock-in late (owner,
   * 16 Dec 2026: "mark his attendance with late"). The same `late_arrival` the admin screens show,
   * so the shift's grace and the policy's tolerance decide it, never the screen. Absent when on
   * time, when HR waived it, or before the day is calculated.
   */
  readonly lateMinutes?: number;
  /** Minutes before the shift's end past HR's grace, from the same calculation (`early_departure`). */
  readonly earlyLeaveMinutes?: number;
}

export interface OwnPunchView {
  readonly kind: string;
  /** Present for a punch made for hourly leave or overtime. */
  readonly purpose?: OwnPunchPurpose;
  readonly occurredAt: Date;
  readonly attendanceDate: string;
  readonly capturedOffline: boolean;
}

export interface OwnAttendanceView {
  /** False when the caller has no linked employment: the app then offers no clock button. */
  readonly linked: boolean;
  /** Today's civil date in the employee's own zone. */
  readonly today: string;
  readonly zone: string;
  readonly fromDate: string;
  readonly toDate: string;
  /** Days with a record, earliest first. A date with no record is simply absent. */
  readonly days: readonly OwnDayView[];
  /** Yesterday's and today's punches, earliest first: enough to say "in since 07:52". */
  readonly recentPunches: readonly OwnPunchView[];
  /**
   * The clock-in still open now, and the date it belongs to; absent when not at work (owner test,
   * 15 Dec 2026). A clock-in forgotten on an earlier day is not open: the app must not offer to
   * close it, nor count its hours into today. See `own-open-stretch.ts`.
   */
  readonly openSince?: Date;
  readonly openDate?: string;
  /**
   * Whether this person's clock-in is checked against a work site (ADR-0084). When true, a punch
   * without the phone's location, or from outside the area, is refused, so the app asks for the
   * location first. Never which site, nor where it is.
   */
  readonly locationRequired: boolean;
  /** Today is an approved day of work from home: clocking in needs no site (owner, 8 Dec 2026). */
  readonly workFromHomeToday?: boolean;
  /**
   * Days of the last two weeks, before today, with a clock-in or clock-out missing that HR has not
   * fixed yet, newest first (owner, 9 Dec 2026: the employee is told the morning after). The date
   * and which punch only.
   */
  readonly missedPunches?: readonly OwnMissedPunchView[];
  /**
   * Punches HR fixed on this person's days in the last month, newest first (employee website,
   * 10 Dec 2026: "missed punches and HR's fixes"). What changed and when only: never who fixed it,
   * the reason HR wrote, or any event identifier.
   */
  readonly recentFixes?: readonly OwnFixView[];
  /**
   * The employee's own requests to HR to fix a missed punch, of the last month, newest first
   * (owner, 10 Dec 2026). What was asked and what HR decided, with HR's note; never who in HR.
   */
  readonly ownRequests?: readonly OwnRequestView[];
  /** How many more requests this month allows, and how far back a request may go. */
  readonly requestAllowance?: OwnRequestAllowance;
}

export interface OwnFixView {
  readonly attendanceDate: string;
  /** Added, moved or removed a punch. */
  readonly kind: 'add_event' | 'amend_event' | 'remove_event';
  /** Which punch it is now, for an added or moved one. */
  readonly punchKind?: string;
  /** The time it now says, for an added or moved one. */
  readonly occurredAt?: string;
  readonly fixedAt: string;
}

/** The exception states that still mark a day: HR's waiver or a newer calculation clears it. */
const MARKING_STATES = new Set(['open', 'resolved']);

/**
 * The days with their late arrival and early departure, as the calculation found them (owner,
 * 16 Dec 2026). Only the caller's own exceptions, re-checked rather than trusting the store filter.
 */
export const withPunctuality = (
  days: readonly OwnDayView[],
  exceptions: readonly {
    readonly employmentId: string;
    readonly attendanceDate: string;
    readonly kind: string;
    readonly state: string;
    readonly minutes?: number;
  }[],
  own: string,
): OwnDayView[] => {
  const late = new Map<string, number>();
  const early = new Map<string, number>();

  for (const one of exceptions) {
    if (one.employmentId !== own || !MARKING_STATES.has(one.state)) continue;
    const into =
      one.kind === 'late_arrival' ? late : one.kind === 'early_departure' ? early : undefined;
    if (into === undefined) continue;
    into.set(one.attendanceDate, Math.max(into.get(one.attendanceDate) ?? 0, one.minutes ?? 0));
  }
  return days.map((day) => {
    const lateMinutes = late.get(day.attendanceDate);
    const earlyLeaveMinutes = early.get(day.attendanceDate);

    return {
      ...day,
      ...(lateMinutes === undefined ? {} : { lateMinutes }),
      ...(earlyLeaveMinutes === undefined ? {} : { earlyLeaveMinutes }),
    };
  });
};

/** How far back the employee sees HR's fixes to their days. */
export const OWN_FIX_DAYS = 31;

const FIX_KINDS = new Set(['add_event', 'amend_event', 'remove_event']);

/** Applied corrections as the employee is shown them, newest day first. */
export const ownFixesOf = (
  corrections: readonly {
    readonly employmentId: string;
    readonly attendanceDate: string;
    readonly kind: string;
    readonly state: string;
    readonly proposedKind?: string;
    readonly proposedOccurredAt?: Date;
    readonly decidedAt?: Date;
    readonly requestedAt: Date;
  }[],
  own: string,
  fromDate: string,
): readonly OwnFixView[] =>
  corrections
    .filter(
      (one) =>
        one.employmentId === own &&
        one.state === 'applied' &&
        FIX_KINDS.has(one.kind) &&
        one.attendanceDate >= fromDate,
    )
    .map((one): OwnFixView => ({
      attendanceDate: one.attendanceDate,
      kind: one.kind as OwnFixView['kind'],
      ...(one.kind !== 'remove_event' && one.proposedKind !== undefined
        ? { punchKind: one.proposedKind }
        : {}),
      ...(one.kind !== 'remove_event' && one.proposedOccurredAt !== undefined
        ? { occurredAt: one.proposedOccurredAt.toISOString() }
        : {}),
      fixedAt: (one.decidedAt ?? one.requestedAt).toISOString(),
    }))
    .sort(
      (left, right) =>
        right.attendanceDate.localeCompare(left.attendanceDate) ||
        right.fixedAt.localeCompare(left.fixedAt),
    );

export interface OwnMissedPunchView {
  readonly attendanceDate: string;
  readonly kind: 'missing_clock_in' | 'missing_clock_out';
}

/** How far back a missed punch is still shown to its employee. */
export const MISSED_PUNCH_DAYS = 14;

/** Open missing-punch exceptions as the employee is shown them: one per day and kind, newest first. */
export const missedPunchesOf = (
  exceptions: readonly {
    readonly attendanceDate: string;
    readonly kind: string;
    readonly state: string;
  }[],
): readonly OwnMissedPunchView[] => {
  const seen = new Set<string>();
  const found: OwnMissedPunchView[] = [];
  for (const one of exceptions) {
    if (one.state !== 'open') continue;
    if (one.kind !== 'missing_clock_in' && one.kind !== 'missing_clock_out') continue;
    const key = `${one.attendanceDate}:${one.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ attendanceDate: one.attendanceDate, kind: one.kind });
  }
  return found.sort((left, right) => right.attendanceDate.localeCompare(left.attendanceDate));
};

export const shiftDate = (civilDate: string, days: number): string =>
  new Date(Date.parse(`${civilDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const spanDays = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** The requested range, bounded, or the week ending today. Never longer than a month. */
export const ownRange = (
  today: string,
  fromDate?: string,
  toDate?: string,
): { readonly fromDate: string; readonly toDate: string } => {
  const to = toDate ?? today;
  const from = fromDate ?? shiftDate(to, 1 - DEFAULT_RANGE_DAYS);

  if (spanDays(from, to) < 0) return { fromDate: to, toDate: to };
  if (spanDays(from, to) >= MAX_OWN_RANGE_DAYS) {
    return { fromDate: shiftDate(to, 1 - MAX_OWN_RANGE_DAYS), toDate: to };
  }
  return { fromDate: from, toDate: to };
};

export const ownDayView = (day: AttendanceDayState): OwnDayView => ({
  attendanceDate: day.attendanceDate,
  dayKind: day.dayKind,
  state: day.state,
  ...(day.expectedStartAt === undefined ? {} : { expectedStartAt: day.expectedStartAt }),
  ...(day.expectedEndAt === undefined ? {} : { expectedEndAt: day.expectedEndAt }),
  expectedMinutes: day.expectedMinutes,
  ...(day.firstInAt === undefined ? {} : { firstInAt: day.firstInAt }),
  ...(day.lastOutAt === undefined ? {} : { lastOutAt: day.lastOutAt }),
  workedMinutes: day.workedMinutes,
  absenceMinutes: day.absenceMinutes,
  leaveState: day.leaveState,
  leaveMinutes: day.leaveMinutes,
});

/**
 * A day not calculated yet, shown with the times its own punches give (owner test, 8 Dec 2026):
 * the first clock in, the last clock out, and the minutes between each clock in and the clock out
 * that follows it. Only for display on the employee's own screen; the calculation, when it runs,
 * replaces these with the policy's figures.
 */
export const withPunchTimes = (day: OwnDayView, punches: readonly OwnPunchView[]): OwnDayView => {
  const firstIn = punches.find((punch) => punch.kind === 'clock_in')?.occurredAt;
  const lastOut = [...punches].reverse().find((punch) => punch.kind === 'clock_out')?.occurredAt;
  const outAfterIn = lastOut !== undefined && (firstIn === undefined || lastOut >= firstIn);

  return {
    ...day,
    ...(firstIn === undefined ? {} : { firstInAt: firstIn }),
    ...(outAfterIn ? { lastOutAt: lastOut } : {}),
    workedMinutes: Math.max(day.workedMinutes, pairedMinutes(punches)),
  };
};

/** The minutes between each clock in and the clock out that follows it. */
const pairedMinutes = (punches: readonly OwnPunchView[]): number => {
  let worked = 0;
  let openedAt: Date | undefined;

  for (const punch of punches) {
    if (punch.kind === 'clock_in') {
      openedAt ??= punch.occurredAt;
    } else if (punch.kind === 'clock_out' && openedAt !== undefined) {
      worked += Math.max(0, Math.floor((punch.occurredAt.getTime() - openedAt.getTime()) / 60_000));
      openedAt = undefined;
    }
  }
  return worked;
};

/** The punches that still count: an event a correction replaced is left out. */
export const currentPunches = (events: readonly TimeEventState[], own: string): OwnPunchView[] => {
  const replaced = new Set(
    events.flatMap((event) =>
      event.supersedesEventId === undefined ? [] : [event.supersedesEventId],
    ),
  );

  return events
    .filter((event) => event.employmentId === own && !replaced.has(event.id))
    .sort((left, right) => left.occurredAt.getTime() - right.occurredAt.getTime())
    .map((event) => ({
      kind: event.kind,
      ...definedPurpose(event),
      occurredAt: event.occurredAt,
      attendanceDate: event.attendanceDate,
      capturedOffline: event.capturedOffline,
    }));
};
