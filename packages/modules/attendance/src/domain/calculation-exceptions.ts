import type { Bounds, CalculationInput, DetectedException } from './calculation-types.js';
import { live, type Pairing } from './pairing.js';
import { dateWithinShift } from './shift-time.js';
import type { ShiftState } from './shift.js';
import { instantAt, minutesBetween } from './zoned-time.js';

/**
 * What the calculation finds wrong with a day, apart from the arithmetic (split from
 * `calculation.ts` for size). Every function here reads the pairing and the input and returns
 * exceptions; none of them changes a figure.
 */

export const punctuality = (
  pairing: Pairing,
  bounds: Bounds,
  input: CalculationInput,
  leaveMinutes: number,
): readonly DetectedException[] => {
  const start = bounds.instants.expectedStartAt;
  const end = bounds.instants.expectedEndAt;
  const shift = input.expectation.shift;

  if (shift === undefined || start === undefined || end === undefined) return [];

  const found: DetectedException[] = [];
  const lateAfter = shift.graceInMinutes + input.policy.lateToleranceMinutes;
  const earlyBefore = shift.graceOutMinutes + input.policy.earlyDepartureToleranceMinutes;

  // Approved partial leave explains the hours it covers: leave in the morning is not lateness, and
  // leave in the afternoon is not an early departure (audit L).
  if (pairing.firstIn !== undefined) {
    const late = minutesBetween(coreStart(shift, start, input), pairing.firstIn);

    if (late > lateAfter && late > leaveMinutes) {
      found.push({ kind: 'late_arrival', severity: 'warning', minutes: late });
    }
  }
  if (pairing.lastOut !== undefined) {
    const early = minutesBetween(pairing.lastOut, coreEnd(shift, end, input));

    if (early > earlyBefore && early > leaveMinutes) {
      found.push({ kind: 'early_departure', severity: 'warning', minutes: early });
    }
  }
  return found;
};

/**
 * Where a flexible arrival is measured from.
 *
 * The shift's own core start where it has one (audit F3): arriving at 10:00 on a shift whose core
 * begins at 10:00 is the arrangement working. A shift with only a flex window keeps the old rule.
 */
const coreStart = (shift: ShiftState, expectedStart: Date, input: CalculationInput): Date => {
  if (shift.coreStartLocal !== undefined) return coreInstant(shift, shift.coreStartLocal, input);
  if (shift.kind !== 'flexible' || shift.flexWindowMinutes === undefined) return expectedStart;
  return new Date(expectedStart.getTime() + shift.flexWindowMinutes * 60_000);
};

const coreEnd = (shift: ShiftState, expectedEnd: Date, input: CalculationInput): Date => {
  if (shift.coreEndLocal !== undefined) return coreInstant(shift, shift.coreEndLocal, input);
  if (shift.kind !== 'flexible' || shift.flexWindowMinutes === undefined) return expectedEnd;
  return new Date(expectedEnd.getTime() - shift.flexWindowMinutes * 60_000);
};

const coreInstant = (shift: ShiftState, wallClock: string, input: CalculationInput): Date =>
  instantAt(
    dateWithinShift(shift, input.attendanceDate, wallClock),
    wallClock,
    input.expectation.zone,
  );

/** Punches that do not pair, and punches that make no sense where they are. */
export const completeness = (
  pairing: Pairing,
  input: CalculationInput,
): readonly DetectedException[] => [...pairingProblems(pairing), ...inputProblems(input)];

const pairingProblems = (pairing: Pairing): readonly DetectedException[] => [
  ...pairing.unmatched.map((event): DetectedException => ({
    kind: event.kind === 'clock_in' ? 'missing_clock_out' : 'missing_clock_in',
    // Blocking, because a day whose end is unknown has no defensible worked figure and must not
    // be signed off or frozen into a payable snapshot.
    severity: 'blocking',
    detail: event.id,
  })),
  // Blocking too: an unknown break end is an unknown deduction from worked time.
  ...pairing.openBreaks.map((event): DetectedException => ({
    kind: 'missing_break_end',
    severity: 'blocking',
    detail: event.id,
  })),
  ...pairing.invalid.map((event): DetectedException => ({
    kind: 'invalid_punch',
    severity: 'warning',
    detail: event.id,
  })),
  ...pairing.tooLong.map((interval): DetectedException => ({
    kind: 'invalid_punch',
    severity: 'blocking',
    minutes: interval.minutes,
    detail: interval.fromEventId,
  })),
  ...pairing.duplicates.map((event): DetectedException => ({
    kind: 'duplicate_punch',
    severity: 'warning',
    detail: event.id,
  })),
];

const inputProblems = (input: CalculationInput): readonly DetectedException[] => [
  ...live(input.events)
    .filter((event) => event.timedByServer === true)
    .map((event): DetectedException => ({
      kind: 'clock_skew',
      severity: 'warning',
      detail: event.id,
    })),
  // The person's own word for when they punched: HR looks before the day can be approved.
  ...live(input.events)
    .filter((event) => event.selfReportedSkewSeconds !== undefined)
    .map((event): DetectedException => ({
      kind: 'clock_skew',
      severity: 'blocking',
      minutes: Math.round(Math.abs(event.selfReportedSkewSeconds ?? 0) / 60),
      detail: event.id,
    })),
  ...(input.employed === false && input.events.length > 0
    ? [{ kind: 'invalid_punch', severity: 'blocking', detail: 'outside_employment' } as const]
    : []),
  ...(arrivedAfterApproval(input)
    ? [{ kind: 'late_event_after_approval', severity: 'warning' } as const]
    : []),
];

/**
 * A punch that reached the server after the day was signed off, other than a correction somebody
 * made on purpose. Before the audit every recalculation of an approved day raised this, punches or
 * not; that noise taught people to wave it through.
 */
const arrivedAfterApproval = (input: CalculationInput): boolean => {
  const approvedAt = input.approvedAt;

  if (!input.wasApproved || approvedAt === undefined) return false;
  return live(input.events).some(
    (event) =>
      event.source !== 'correction' &&
      event.receivedAt !== undefined &&
      event.receivedAt.getTime() > approvedAt.getTime(),
  );
};

/** Whether somebody was where they were expected, and whether they were expected at all. */
const attendedOn = (pairing: Pairing): boolean =>
  pairing.work.length > 0 || pairing.unmatched.length > 0 || pairing.tooLong.length > 0;

const dayKindException = (
  input: CalculationInput,
  expected: boolean,
): DetectedException | undefined => {
  const kind = input.expectation.rosterEntry?.kind ?? input.expectation.dayKind;

  if (kind === 'rest') return { kind: 'rest_day_work', severity: 'information' };
  if (kind === 'holiday') return { kind: 'holiday_work', severity: 'information' };
  return expected ? undefined : { kind: 'unscheduled_attendance', severity: 'warning' };
};

export const presence = (
  pairing: Pairing,
  bounds: Bounds,
  input: CalculationInput,
  leaveMinutes: number,
): readonly DetectedException[] => {
  const attended = attendedOn(pairing);
  const expected = bounds.expectedMinutes > 0;

  if (expected && !attended) {
    // Leave that covers the whole day explains it, and there is nothing to ask anybody.
    return leaveMinutes >= bounds.expectedMinutes ? [] : [absenceException(input)];
  }
  if (!attended || input.employed === false) return [];

  const onLeave = input.leave.state === 'applied' && input.leave.fullDay === true;
  const dayKind = dayKindException(input, expected);

  return [
    ...(onLeave ? [{ kind: 'worked_on_leave', severity: 'warning' } as const] : []),
    ...(dayKind === undefined ? [] : [dayKind]),
  ];
};

/**
 * The difference between "nobody can tell" and "somebody checked".
 *
 * With Leave unavailable the answer is `absence_pending_explanation`, never `absent_unexplained`.
 * Asserting that an employee was absent without leave when the system has no way to know is a false
 * statement on their record, and it is the one this module refuses to make (ADR-0056).
 */
const absenceException = (input: CalculationInput): DetectedException => {
  const blocking = input.policy.absenceBlocksApproval;

  if (input.leave.state === 'unknown') {
    return {
      kind: 'absence_pending_explanation',
      severity: blocking ? 'blocking' : 'warning',
    };
  }
  return { kind: 'absent_unexplained', severity: blocking ? 'blocking' : 'warning' };
};

export const overtimeOf = (
  candidateMinutes: number,
  input: CalculationInput,
): readonly DetectedException[] => {
  if (candidateMinutes === 0) return [];
  return [
    {
      kind: 'overtime_candidate',
      // Blocking only where the tenant said overtime needs a decision. Attendance never decides
      // that it does: whether unapproved overtime is payable is a policy and a jurisdiction
      // question, not a product opinion.
      severity: input.policy.overtimeRequiresApproval ? 'blocking' : 'information',
      minutes: candidateMinutes,
    },
  ];
};

/**
 * Working-time limits, where the policy sets them (a country pack supplies the law's: Jordan
 * Labour Law Art. 56, 8 hours a day and 48 a week). Warnings: the law allows overtime by agreement
 * (Art. 57), so going past a limit is a question for HR, not a refusal.
 */
export const limits = (worked: number, input: CalculationInput): readonly DetectedException[] => {
  const found: DetectedException[] = [];
  const daily = input.policy.dailyLimitMinutes;
  const weekly = input.policy.weeklyLimitMinutes;

  if (daily !== undefined && worked > daily) {
    found.push({ kind: 'daily_limit_exceeded', severity: 'warning', minutes: worked - daily });
  }
  if (weekly !== undefined) {
    const week = (input.weekWorkedBeforeMinutes ?? 0) + worked;

    if (week > weekly && worked > 0) {
      found.push({
        kind: 'weekly_limit_exceeded',
        severity: 'warning',
        minutes: Math.min(worked, week - weekly),
      });
    }
  }
  return found;
};
