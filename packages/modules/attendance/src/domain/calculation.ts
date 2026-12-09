import { createHash } from 'node:crypto';

import { roundMinutes, roundWith, type PolicyState } from './attendance-policy.js';
import {
  addDays,
  isExpectedToWork,
  type DayKind,
  type ExceptionKind,
  type ExceptionSeverity,
  type LeaveState,
} from './attendance-vocabulary.js';
import { live, pair, type PairableEvent, type Pairing } from './pairing.js';
import type { SegmentState, ShiftState } from './shift.js';
import type { RosterEntryState } from './roster-entry.js';
import { dateWithinShift, expectedMinutesOf, spanMinutes } from './shift.js';
import {
  completeness,
  limits,
  overtimeOf,
  presence,
  punctuality,
} from './calculation-exceptions.js';
import { instantAt, shiftBoundsOn } from './zoned-time.js';

/**
 * The calculation. Events plus expectation plus policy plus what Leave could say, in, and one
 * attendance result out.
 *
 * **Pure.** No clock, no database, no randomness. The same inputs give the same outputs for ever,
 * which is what makes a re-run of March reproduce March and what lets this be tested against a
 * table of scenarios rather than against a database.
 *
 * **Nothing here decides what time is worth.** It produces minutes in named buckets;
 * `overtimeCandidateMinutes` is a candidate and the word is load-bearing (ADR-0054).
 */

/**
 * 2 since the 9 Dec 2026 attendance audit: unpaid breaks are deducted from the expected day and
 * from unpunched worked time, raw and night minutes are kept, and the exceptions name what they
 * mean. Part of the digest, so every day calculated by version 1 reads as stale and is redone.
 */
export const CALCULATION_VERSION = 2;

export interface Expectation {
  readonly dayKind: DayKind;
  readonly zone: string;
  readonly shift?: ShiftState;
  readonly segments: readonly SegmentState[];
  readonly rosterEntry?: RosterEntryState;
  readonly scheduleId?: string;
  readonly scheduleVersion?: number;
}

export interface LeaveOverlay {
  readonly state: LeaveState;
  readonly minutes: number;
  /**
   * Leave covers the whole day. Its minutes are then the day's *expected* minutes, worked out in
   * the same calculation, so the first calculation of a day already knows them (audit H-1).
   */
  readonly fullDay?: boolean;
}

export interface CalculationInput {
  readonly attendanceDate: string;
  readonly events: readonly PairableEvent[];
  readonly expectation: Expectation;
  readonly policy: PolicyState;
  readonly leave: LeaveOverlay;
  /** True when the day was already signed off. A late event then asks a human rather than voiding it. */
  readonly wasApproved: boolean;
  /** When it was signed off. Only an event *received* after this is a late event (audit M). */
  readonly approvedAt?: Date;
  /** Minutes already worked earlier in the same week, for the weekly limit. */
  readonly weekWorkedBeforeMinutes?: number;
  /** False on a date outside the employment: nothing is expected, and a punch there is refused. */
  readonly employed?: boolean | undefined;
}

export interface DetectedException {
  readonly kind: ExceptionKind;
  readonly severity: ExceptionSeverity;
  readonly minutes?: number;
  readonly detail?: string;
}

export interface CalculationResult {
  readonly dayKind: DayKind;
  readonly expectedStartAt?: Date;
  readonly expectedEndAt?: Date;
  readonly expectedMinutes: number;
  readonly expectedBreakMinutes: number;
  readonly firstInAt?: Date;
  readonly lastOutAt?: Date;
  readonly workedMinutes: number;
  /** Worked minutes before any rounding: the figure a rounding dispute is settled against (F6). */
  readonly rawWorkedMinutes: number;
  /** Worked minutes inside the policy's night window. 0 when it sets none. */
  readonly nightMinutes: number;
  readonly breakMinutesTaken: number;
  readonly paidBreakMinutes: number;
  readonly regularCandidateMinutes: number;
  readonly overtimeCandidateMinutes: number;
  /**
   * Unpaid **break** minutes: punched, or scheduled and deducted. Never absence. Payroll reads
   * `absenceMinutes` for time not worked (audit C-2).
   */
  readonly unpaidMinutes: number;
  readonly absenceMinutes: number;
  readonly leaveState: LeaveState;
  readonly leaveMinutes: number;
  readonly exceptions: readonly DetectedException[];
  readonly calculationVersion: number;
  readonly inputsDigest: string;
}

export const calculate = (input: CalculationInput): CalculationResult => {
  const pairing = pair(input.events, {
    duplicateWindowSeconds: input.policy.duplicateWindowSeconds,
    maxIntervalMinutes: input.policy.maxIntervalMinutes,
  });
  const bounds = expectedBounds(input);
  const leaveMinutes = leaveMinutesOf(input.leave, bounds.expectedMinutes);
  const worked = workedMinutesOf(pairing, bounds, input);
  const buckets = bucketsOf(worked, bounds.expectedMinutes, leaveMinutes, input);
  const exceptions = [
    ...punctuality(pairing, bounds, input, leaveMinutes),
    ...completeness(pairing, input),
    ...presence(pairing, bounds, input, leaveMinutes),
    ...overtimeOf(buckets.overtimeCandidateMinutes, input),
    ...limits(worked.worked, input),
  ];

  return {
    dayKind: input.expectation.dayKind,
    ...bounds.instants,
    expectedMinutes: bounds.expectedMinutes,
    expectedBreakMinutes: bounds.expectedBreakMinutes,
    ...(pairing.firstIn === undefined ? {} : { firstInAt: pairing.firstIn }),
    ...(pairing.lastOut === undefined ? {} : { lastOutAt: pairing.lastOut }),
    workedMinutes: worked.worked,
    rawWorkedMinutes: worked.raw,
    nightMinutes: worked.night,
    breakMinutesTaken: worked.breaks,
    paidBreakMinutes: worked.paidBreaks,
    ...buckets,
    leaveState: input.leave.state,
    leaveMinutes,
    exceptions,
    calculationVersion: CALCULATION_VERSION,
    inputsDigest: digestOf(input),
  };
};

const leaveMinutesOf = (leave: LeaveOverlay, expected: number): number => {
  if (leave.state !== 'applied') return 0;
  return leave.fullDay === true ? expected : Math.min(expected, Math.max(0, leave.minutes));
};

interface Window {
  readonly from: Date;
  readonly to: Date;
}

export interface Bounds {
  readonly instants: { readonly expectedStartAt?: Date; readonly expectedEndAt?: Date };
  readonly expectedMinutes: number;
  readonly expectedBreakMinutes: number;
  /** The scheduled unpaid breaks, as instants, for the unpunched-break deduction. */
  readonly unpaidBreakWindows: readonly Window[];
}

const NO_BOUNDS: Bounds = {
  instants: {},
  expectedMinutes: 0,
  expectedBreakMinutes: 0,
  unpaidBreakWindows: [],
};

/**
 * When the person was expected, as instants.
 *
 * Converted in the schedule's zone, and the end moved to the next civil date when the shift crosses
 * midnight — never by adding twenty-four hours. That distinction is what makes a night shift
 * spanning a daylight-saving transition the length it really was.
 */
const expectedBounds = (input: CalculationInput): Bounds => {
  const shift = input.expectation.shift;

  if (shift === undefined || !expectedToday(input)) return NO_BOUNDS;

  const { startAt, endAt } = shiftBoundsOn(
    input.attendanceDate,
    shift.startLocal,
    shift.endLocal,
    input.expectation.zone,
  );
  const unpaid = input.expectation.segments.filter(
    (segment) => segment.kind === 'break' && !segment.paid,
  );

  return {
    instants: { expectedStartAt: startAt, expectedEndAt: endAt },
    // The shift's authored figure where one was authored; otherwise its work less its unpaid
    // breaks (audit F2). A transition day did not change what was asked of the person.
    expectedMinutes: expectedMinutesOf(shift, input.expectation.segments),
    expectedBreakMinutes: unpaid.reduce(
      (total, segment) => total + spanMinutes(segment.startLocal, segment.endLocal),
      0,
    ),
    unpaidBreakWindows: unpaid.map((segment) => wallWindow(input, shift, segment)),
  };
};

const wallWindow = (input: CalculationInput, shift: ShiftState, segment: SegmentState): Window => {
  const from = instantAt(
    dateWithinShift(shift, input.attendanceDate, segment.startLocal),
    segment.startLocal,
    input.expectation.zone,
  );

  return {
    from,
    to: new Date(from.getTime() + spanMinutes(segment.startLocal, segment.endLocal) * 60_000),
  };
};

const expectedToday = (input: CalculationInput): boolean => {
  if (input.employed === false) return false;

  const entry = input.expectation.rosterEntry;

  if (entry !== undefined) return isExpectedToWork(entry.kind);
  return input.expectation.dayKind === 'working';
};

interface Worked {
  readonly worked: number;
  readonly raw: number;
  readonly night: number;
  readonly breaks: number;
  readonly paidBreaks: number;
  readonly unpaidBreaks: number;
}

/** Minutes two windows share. */
const overlapMinutes = (left: Window, right: Window): number => {
  const from = Math.max(left.from.getTime(), right.from.getTime());
  const to = Math.min(left.to.getTime(), right.to.getTime());

  return to > from ? Math.round((to - from) / 60_000) : 0;
};

const overlapWith = (windows: readonly Window[], intervals: readonly Window[]): number =>
  windows.reduce(
    (total, window) =>
      total + intervals.reduce((sum, interval) => sum + overlapMinutes(window, interval), 0),
    0,
  );

/**
 * How long the person actually worked.
 *
 * An unpaid break is deducted from the worked total; a paid one is not, which is the whole reason
 * the flag exists. **Which breaks are paid is a property of the shift, not of the punches** — a
 * person cannot make their own break paid by punching it — so the paid allowance comes from the
 * shift's segments and the break actually taken is credited up to that allowance.
 *
 * **A scheduled unpaid break nobody punched is still a break** (audit F2): the time the person was
 * clocked in across the scheduled break window, less the unpaid break they did punch, is deducted,
 * unless the policy says the tenant pays through unpunched breaks.
 *
 * Rounding is applied once, at the end, so two ten-minute intervals do not each round up into a
 * quarter of an hour. The unrounded figure is kept beside it (audit F6).
 */
const workedMinutesOf = (pairing: Pairing, bounds: Bounds, input: CalculationInput): Worked => {
  const gross = pairing.work.reduce((total, interval) => total + interval.minutes, 0);
  const breaks = pairing.breaks.reduce((total, interval) => total + interval.minutes, 0);
  const allowance = input.expectation.segments
    .filter((segment) => segment.kind === 'break' && segment.paid)
    .reduce((total, segment) => total + spanMinutes(segment.startLocal, segment.endLocal), 0);
  const paidBreaks = Math.min(breaks, allowance);
  const punchedUnpaid = breaks - paidBreaks;
  const scheduledUnpaid = input.policy.deductUnpunchedBreaks
    ? overlapWith(bounds.unpaidBreakWindows, pairing.work)
    : 0;
  const unpaidBreaks = punchedUnpaid + Math.max(0, scheduledUnpaid - punchedUnpaid);
  const raw = Math.max(0, gross - unpaidBreaks);

  return {
    worked: Math.max(0, roundMinutes(raw, input.policy)),
    raw,
    night: nightMinutesOf(pairing, input),
    breaks,
    paidBreaks,
    unpaidBreaks,
  };
};

/** Worked minutes inside the policy's night window, which may run through midnight. */
const nightMinutesOf = (pairing: Pairing, input: CalculationInput): number => {
  const { nightStartLocal, nightEndLocal } = input.policy;

  if (nightStartLocal === undefined || nightEndLocal === undefined) return 0;

  const nights = [-1, 0, 1].map((offset) => {
    const from = instantAt(
      addDays(input.attendanceDate, offset),
      nightStartLocal,
      input.expectation.zone,
    );

    return {
      from,
      to: new Date(from.getTime() + spanMinutes(nightStartLocal, nightEndLocal) * 60_000),
    };
  });

  return Math.max(0, overlapWith(nights, pairing.work) - overlapWith(nights, pairing.breaks));
};

interface Buckets {
  readonly regularCandidateMinutes: number;
  readonly overtimeCandidateMinutes: number;
  readonly unpaidMinutes: number;
  readonly absenceMinutes: number;
}

const NO_BUCKETS: Buckets = {
  regularCandidateMinutes: 0,
  overtimeCandidateMinutes: 0,
  unpaidMinutes: 0,
  absenceMinutes: 0,
};

/**
 * Worked time, split into the buckets Payroll will read.
 *
 * Overtime begins beyond the expected day *plus* the policy's threshold, so a tenant who has
 * configured nothing gets overtime the moment the day is exceeded and a tenant who has configured
 * fifteen minutes gets a quarter of an hour of tolerance. Neither figure ships. Overtime may be
 * rounded on its own; the regular bucket keeps every minute up to the threshold.
 *
 * Absence is what was expected and not worked, less whatever leave covered — and when Leave cannot
 * be asked, it is still counted as absence *minutes* while the day's exception says plainly that
 * nobody could check (ADR-0056).
 */
const bucketsOf = (
  worked: Worked,
  expected: number,
  leaveMinutes: number,
  input: CalculationInput,
): Buckets => {
  // Outside the employment nothing is payable: the punch stays on the day, flagged, for HR.
  if (input.employed === false) return NO_BUCKETS;

  const overtimeFrom = expected + input.policy.overtimeThresholdMinutes;
  const beyond = Math.max(0, worked.worked - overtimeFrom);

  return {
    regularCandidateMinutes: worked.worked - beyond,
    overtimeCandidateMinutes: roundWith(
      beyond,
      input.policy.overtimeRoundingMinutes,
      input.policy.overtimeRoundingMode,
    ),
    unpaidMinutes: worked.unpaidBreaks,
    absenceMinutes: Math.max(0, expected - worked.worked - leaveMinutes),
  };
};

/**
 * A fingerprint of everything the calculation read.
 *
 * Two things depend on it. **Reproducibility**: the same digest and the same version must give the
 * same result, and a test asserts it. **Staleness**: a day whose digest would differ is a day whose
 * inputs moved, which is how recalculation is found by asking rather than by being told (ADR-0053).
 * The version is part of it (audit M), so a change to the rules reads as a change to the inputs.
 */
const digestOf = (input: CalculationInput): string => {
  const parts = [
    `v${CALCULATION_VERSION}`,
    input.attendanceDate,
    input.expectation.zone,
    input.expectation.dayKind,
    input.expectation.shift?.id ?? '-',
    input.expectation.scheduleId ?? '-',
    String(input.expectation.scheduleVersion ?? 0),
    input.expectation.rosterEntry?.id ?? '-',
    input.policy.id,
    String(input.policy.versionNumber),
    input.leave.state,
    String(input.leave.minutes),
    input.leave.fullDay === true ? 'full' : 'part',
    input.employed === false ? 'outside' : 'employed',
    String(input.weekWorkedBeforeMinutes ?? 0),
    ...live(input.events).map((event) => `${event.id}:${event.occurredAt.toISOString()}`),
  ].join('|');

  return createHash('sha256').update(parts).digest('hex');
};
