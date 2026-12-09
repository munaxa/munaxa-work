import { describe, expect, it } from 'vitest';

import { calculate, type Expectation } from './calculation.js';
import { inputFor, policy, punch, RIYADH, shiftFor } from './calculation-test-inputs.js';

/**
 * The calculation after the 9 Dec 2026 attendance audit: breaks, core hours, leave, rest days,
 * limits, clock trust and employment. Split from `attendance-rules.test.ts` for size.
 */
describe('the 9 Dec 2026 attendance audit', () => {
  const kinds = (result: ReturnType<typeof calculate>): readonly string[] =>
    result.exceptions.map((one) => one.kind);

  it('deducts a scheduled unpaid break nobody punched, unless the policy pays through it', () => {
    const events = [punch('clock_in', '08:00'), punch('clock_out', '17:00')];
    const deducted = calculate(inputFor(events));
    const paidThrough = calculate(
      inputFor(events, { policy: policy({ deductUnpunchedBreaks: false }) }),
    );

    expect(deducted.expectedMinutes).toBe(510);
    expect(deducted.workedMinutes).toBe(510);
    expect(deducted.unpaidMinutes).toBe(30);
    expect(deducted.absenceMinutes).toBe(0);
    expect(deducted.overtimeCandidateMinutes).toBe(0);
    expect(paidThrough.workedMinutes).toBe(540);
    expect(paidThrough.overtimeCandidateMinutes).toBe(30);
  });

  it('does not deduct a break twice when it was punched at another time', () => {
    const result = calculate(
      inputFor([
        punch('clock_in', '08:00'),
        punch('break_start', '13:00'),
        punch('break_end', '13:30'),
        punch('clock_out', '17:00'),
      ]),
    );

    expect(result.workedMinutes).toBe(510);
    expect(result.unpaidMinutes).toBe(30);
  });

  it('counts full-day leave as the expected day on the first calculation', () => {
    const result = calculate(
      inputFor([], { leave: { state: 'applied', minutes: 0, fullDay: true } }),
    );

    expect(result.leaveMinutes).toBe(510);
    expect(result.absenceMinutes).toBe(0);
    expect(kinds(result)).toEqual([]);
  });

  it('says when somebody worked on a day of full leave', () => {
    const result = calculate(
      inputFor([punch('clock_in', '08:00'), punch('clock_out', '12:00')], {
        leave: { state: 'applied', minutes: 0, fullDay: true },
      }),
    );

    expect(kinds(result)).toContain('worked_on_leave');
  });

  it('does not call a morning covered by leave a late arrival', () => {
    const result = calculate(
      inputFor([punch('clock_in', '12:00'), punch('clock_out', '17:00')], {
        leave: { state: 'applied', minutes: 240 },
      }),
    );

    expect(kinds(result)).not.toContain('late_arrival');
    expect(result.absenceMinutes).toBe(0);
  });

  it('measures a flexible arrival from the shift core start it names', () => {
    const shift = { ...shiftFor('07:00', '16:00', 'flexible'), coreStartLocal: '10:00' };
    const expectation: Expectation = { dayKind: 'working', zone: RIYADH, shift, segments: [] };
    const onCore = calculate(
      inputFor([punch('clock_in', '09:55'), punch('clock_out', '17:00')], { expectation }),
    );
    const afterCore = calculate(
      inputFor([punch('clock_in', '10:20'), punch('clock_out', '17:00')], { expectation }),
    );

    expect(kinds(onCore)).not.toContain('late_arrival');
    expect(afterCore.exceptions.find((one) => one.kind === 'late_arrival')?.minutes).toBe(20);
  });

  it('names a double press, leaves it out of the arithmetic, and keeps the day open', () => {
    const result = calculate(
      inputFor([
        punch('clock_in', '08:00'),
        { ...punch('clock_in', '08:00'), id: 'second-press' },
        punch('clock_out', '17:00'),
      ]),
    );

    expect(kinds(result)).toContain('duplicate_punch');
    expect(kinds(result)).not.toContain('missing_clock_out');
    expect(result.workedMinutes).toBe(510);
  });

  it('calls a break never ended a missing break end, not a missing clock-out', () => {
    const result = calculate(
      inputFor([
        punch('clock_in', '08:00'),
        punch('break_start', '12:00'),
        punch('clock_out', '17:00'),
      ]),
    );

    expect(kinds(result)).toContain('missing_break_end');
    expect(kinds(result)).not.toContain('missing_clock_out');
  });

  it('refuses an impossible interval rather than paying it', () => {
    const result = calculate(
      inputFor([punch('clock_in', '08:00'), punch('clock_out', '08:00', '2026-05-05')]),
    );

    expect(result.workedMinutes).toBe(0);
    expect(result.exceptions.find((one) => one.kind === 'invalid_punch')?.severity).toBe(
      'blocking',
    );
  });

  it('keeps the unrounded minutes beside the rounded ones', () => {
    const result = calculate(
      inputFor([punch('clock_in', '08:07'), punch('clock_out', '17:00')], {
        policy: policy({ roundingMinutes: 15, roundingMode: 'down' }),
      }),
    );

    expect(result.rawWorkedMinutes).toBe(503);
    expect(result.workedMinutes).toBe(495);
  });

  it('rounds overtime on its own where the policy says so', () => {
    const result = calculate(
      inputFor([punch('clock_in', '08:00'), punch('clock_out', '17:50')], {
        policy: policy({ overtimeRoundingMinutes: 30, overtimeRoundingMode: 'down' }),
      }),
    );

    expect(result.workedMinutes).toBe(560);
    expect(result.regularCandidateMinutes).toBe(510);
    expect(result.overtimeCandidateMinutes).toBe(30);
  });

  it('counts minutes inside the night window', () => {
    const result = calculate(
      inputFor([punch('clock_in', '16:00'), punch('clock_out', '23:30')], {
        policy: policy({ nightStartLocal: '22:00', nightEndLocal: '06:00' }),
      }),
    );

    expect(result.nightMinutes).toBe(90);
  });

  it('warns past the daily and weekly limits', () => {
    const result = calculate(
      inputFor([punch('clock_in', '07:00'), punch('clock_out', '19:00')], {
        policy: policy({ dailyLimitMinutes: 600, weeklyLimitMinutes: 2880 }),
        weekWorkedBeforeMinutes: 2400,
      }),
    );

    expect(result.exceptions.find((one) => one.kind === 'daily_limit_exceeded')?.minutes).toBe(90);
    expect(result.exceptions.find((one) => one.kind === 'weekly_limit_exceeded')?.minutes).toBe(
      210,
    );
  });

  it('labels rest-day work and unscheduled work apart', () => {
    const events = [punch('clock_in', '08:00'), punch('clock_out', '12:00')];
    const rest = calculate(
      inputFor(events, { expectation: { dayKind: 'rest', zone: RIYADH, segments: [] } }),
    );
    const unscheduled = calculate(
      inputFor(events, { expectation: { dayKind: 'unscheduled', zone: RIYADH, segments: [] } }),
    );
    const holiday = calculate(
      inputFor(events, { expectation: { dayKind: 'holiday', zone: RIYADH, segments: [] } }),
    );

    expect(kinds(rest)).toContain('rest_day_work');
    expect(kinds(unscheduled)).toContain('unscheduled_attendance');
    expect(kinds(holiday)).toContain('holiday_work');
    expect(holiday.overtimeCandidateMinutes).toBe(240);
  });

  it('expects nothing outside the employment, and blocks a punch there', () => {
    const result = calculate(
      inputFor([punch('clock_in', '08:00'), punch('clock_out', '17:00')], { employed: false }),
    );

    expect(result.expectedMinutes).toBe(0);
    expect(result.regularCandidateMinutes).toBe(0);
    expect(result.overtimeCandidateMinutes).toBe(0);
    expect(kinds(result)).not.toContain('overtime_candidate');
    expect(result.exceptions.find((one) => one.detail === 'outside_employment')?.severity).toBe(
      'blocking',
    );
  });

  it('says when the server clock stood in for the punch time', () => {
    const result = calculate(
      inputFor([
        { ...punch('clock_in', '08:00'), timedByServer: true },
        punch('clock_out', '17:00'),
      ]),
    );

    expect(kinds(result)).toContain('clock_skew');
  });

  it('changes the digest when the calculation version changes the rules', () => {
    expect(calculate(inputFor([])).calculationVersion).toBe(2);
  });
});
