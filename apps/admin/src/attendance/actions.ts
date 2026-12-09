'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf } from '../shell/form-data';
import { finish, report } from '../shell/form-result';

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
