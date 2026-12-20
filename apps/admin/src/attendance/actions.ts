'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, optionalText, text } from '../shell/form-data';
import { finish, refuse, report } from '../shell/form-result';
import { instantAt } from './punch-time';

/**
 * What the Attendance register can change, as the signed-in person (redesign step 3).
 *
 * One operation for now: recalculate the days whose inputs moved after they were calculated. It is
 * Attendance's own command behind its own permission (`attendance.recalculate`), idempotent and
 * bounded by the module, so pressing it twice does no harm and a large backlog is taken in turns.
 * The body names no employment or date, which tells the module to take the stale days in order.
 */
interface Recalculated {
  readonly examined: number;
  readonly recalculated: number;
  readonly unchanged: number;
  readonly failures: readonly { readonly attendanceDayId: string; readonly reason: string }[];
}

/** One press takes the stale days in turns of 200 until none are left (or ten turns). */
const TURNS = 10;
const NO_POLICY = 'attendance.rejection.no_policy_in_force';

interface Tally {
  readonly done: number[];
  readonly failed: Map<string, string>;
}

const doneOf = (tally: Tally): number => tally.done.reduce((sum, value) => sum + value, 0);

const recalculateInTurns = async (tally: Tally): Promise<WriteOutcome<Recalculated>> => {
  let first: WriteOutcome<Recalculated> = { kind: 'failed', status: 0 };
  for (let turn = 0; turn < TURNS; turn += 1) {
    const outcome = await apiSend<Recalculated>('POST', '/attendance/recalculation', {});
    if (turn === 0) first = outcome;
    if (outcome.kind !== 'ok' || outcome.value === undefined) break;
    const value = outcome.value;
    tally.done.push(value.recalculated + value.unchanged);
    for (const failure of value.failures) tally.failed.set(failure.attendanceDayId, failure.reason);
    // A turn that cleared nothing new is the last: what is left failed and stays marked.
    if (value.recalculated + value.unchanged === 0 || value.examined < 200) break;
  }
  return first;
};

/**
 * A company that never published attendance rules has days nobody can calculate. The rules the
 * module defines with nothing configured are inert (no grace period, no rounding, no overtime
 * threshold: ADR 00B), so publishing them decides nothing for the company; it only lets the days
 * be counted. HR can change them later. Refused (no right to manage rules) means nothing changes.
 */
const publishInertRules = async (): Promise<boolean> => {
  const defined = await apiSend<{ readonly policyId: string }>('POST', '/attendance/policies', {
    code: 'standard',
    name: { en: 'Standard attendance rules', ar: 'قواعد الحضور الأساسية' },
    effectiveFrom: '2000-01-01',
  });
  if (defined.kind !== 'ok' || defined.value === undefined) return false;
  const published = await apiSend(
    'POST',
    `/attendance/policies/${encodeURIComponent(defined.value.policyId)}/publication`,
    { expectedVersion: 1 },
  );
  return published.kind === 'ok';
};

const onlyNoPolicy = (tally: Tally): boolean =>
  tally.failed.size > 0 && [...tally.failed.values()].every((reason) => reason === NO_POLICY);

export const recalculateAttendance = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const tally: Tally = { done: [], failed: new Map() };
  const first = await recalculateInTurns(tally);
  if (first.kind !== 'ok') return finish(first, back, 'admin.result.attendanceRecalculated');

  if (doneOf(tally) === 0 && onlyNoPolicy(tally) && (await publishInertRules())) {
    tally.failed.clear();
    await recalculateInTurns(tally);
  }
  const done = doneOf(tally);
  const { failed } = tally;

  // Owner test 9 Dec: the button "did nothing" because every day failed (no attendance policy
  // published) and the screen still said "being recalculated". Now it says what happened and why.
  if (failed.size === 0) {
    return report(back, 'success', 'admin.attendanceRecalc.done', { done });
  }
  const noPolicy = onlyNoPolicy(tally);
  return report(
    back,
    done === 0 ? 'danger' : 'success',
    noPolicy ? 'admin.attendanceRecalc.noPolicy' : 'admin.attendanceRecalc.someFailed',
    { done, failed: failed.size },
  );
};

const DIRECT_KINDS = new Set(['add_event', 'amend_event', 'remove_event']);
const EVENT_KINDS = new Set(['clock_in', 'clock_out', 'break_start', 'break_end']);
const REASONS = new Set(['forgot-punch', 'device-fault', 'wrong-time', 'other']);

/**
 * HR fixes a punch directly (owner, 9 Dec 2026): add a missing one, change a time, or take one
 * out, with a reason. Attendance applies it at once, recalculates the day and keeps the original
 * punch and the correction in the history. Refused on the person's own day, by the module.
 */
const punchFixProblem = (fix: {
  readonly kind: string;
  readonly reasonCode: string;
  readonly justification: string;
  readonly target: string;
  readonly eventKind: string;
  readonly occurredAt: Date | undefined;
}): string | undefined => {
  if (!DIRECT_KINDS.has(fix.kind) || !REASONS.has(fix.reasonCode) || fix.justification === '') {
    return 'admin.punchFix.incomplete';
  }
  if (fix.kind !== 'add_event' && fix.target === '') return 'admin.punchFix.choosePunch';
  const timed = fix.kind !== 'remove_event';
  if (timed && (fix.occurredAt === undefined || !EVENT_KINDS.has(fix.eventKind))) {
    return 'admin.punchFix.timeNeeded';
  }
  return undefined;
};

/** The fix as Attendance takes it, or the message that says what is missing. */
/**
 * A clock-out typed earlier than the clock-in it closes (in 17:00, out 01:30) is the next
 * morning: To fix sends the clock-in's time as nextDayIfBefore so HR types only the time.
 */
const punchDateOf = (
  attendanceDate: string,
  time: string,
  eventKind: string,
  nextDayIfBefore: string | undefined,
): string => {
  if (eventKind !== 'clock_out' || nextDayIfBefore === undefined) return attendanceDate;
  if (!/^\d{2}:\d{2}$/.test(time) || time >= nextDayIfBefore.slice(0, 5)) return attendanceDate;
  const next = new Date(`${attendanceDate}T00:00:00Z`);
  if (Number.isNaN(next.getTime())) return attendanceDate;
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

const punchFixOf = (form: FormData): Record<string, unknown> | string => {
  const kind = text(form, 'kind');
  const attendanceDate = text(form, 'attendanceDate');
  const reasonCode = text(form, 'reasonCode');
  const justification = text(form, 'justification');
  const target = text(form, 'targetEventId');
  const eventKind = text(form, 'eventKind');
  const moves = kind !== 'add_event';
  const time = text(form, 'time');
  const occurredAt =
    kind === 'remove_event'
      ? undefined
      : instantAt(
          punchDateOf(attendanceDate, time, eventKind, optionalText(form, 'nextDayIfBefore')),
          time,
          optionalText(form, 'zone') ?? 'UTC',
        );
  const problem = punchFixProblem({
    kind,
    reasonCode,
    justification,
    target,
    eventKind,
    occurredAt,
  });
  if (problem !== undefined) return problem;
  return {
    employmentId: text(form, 'employmentId'),
    attendanceDate,
    kind,
    ...(moves ? { targetEventId: target } : {}),
    ...(occurredAt === undefined
      ? {}
      : { proposedKind: eventKind, proposedOccurredAt: occurredAt.toISOString() }),
    reasonCode,
    justification: justification.slice(0, 1000),
  };
};

export const correctPunchDirectly = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const fix = punchFixOf(form);
  if (typeof fix === 'string') return refuse(back, fix);
  const outcome = await apiSend('POST', '/attendance/corrections/direct', fix);
  return finish(outcome, back, 'admin.punchFix.done');
};
