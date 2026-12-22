import { describe, expect, it } from 'vitest';

import { calculate, type LeaveOverlay } from './calculation.js';
import { RIYADH, inputFor, punch, shiftFor } from './calculation-test-inputs.js';

/**
 * First in, last out (owner, 22 Dec 2026): a day runs from its first punch to its last, whichever
 * button each was, less the unpaid break. Time away is covered by a leave request: approved
 * part-day leave comes off the worked time where it sits, and never twice.
 *
 * The test shift is 08:00 to 17:00 with an unpaid 12:00 to 12:30 break: 510 minutes expected.
 */
const leave = (pieces: LeaveOverlay['pieces']): LeaveOverlay => ({
  state: 'applied',
  minutes: (pieces ?? []).reduce((total, piece) => total + piece.minutes, 0),
  ...(pieces === undefined ? {} : { pieces }),
});

const kinds = (result: ReturnType<typeof calculate>): readonly string[] =>
  result.exceptions.map((exception) => exception.kind);

describe('first in, last out', () => {
  it('closes a day with two clock-ins from the first punch to the last', () => {
    const result = calculate(inputFor([punch('clock_in', '08:00'), punch('clock_in', '17:00')]));

    expect(result.workedMinutes).toBe(510);
    expect(kinds(result)).not.toContain('missing_clock_out');
    expect(kinds(result)).not.toContain('missing_clock_in');
  });

  it('counts time away with no leave as part of the day', () => {
    const result = calculate(
      inputFor([
        punch('clock_in', '08:00'),
        punch('clock_out', '10:00'),
        punch('clock_in', '11:00'),
        punch('clock_out', '17:00'),
      ]),
    );

    expect(result.workedMinutes).toBe(510);
  });

  it('still reports a day with a single punch as missing its clock-out', () => {
    const result = calculate(inputFor([punch('clock_in', '08:00')]));

    expect(result.workedMinutes).toBe(0);
    expect(kinds(result)).toContain('missing_clock_out');
  });

  it('takes hourly leave in the middle of the day off the worked time', () => {
    const result = calculate(
      inputFor([punch('clock_in', '08:00'), punch('clock_out', '17:00')], {
        leave: leave([{ minutes: 120, startLocal: '14:00' }]),
      }),
    );

    expect(result.workedMinutes).toBe(390);
    expect(result.leaveMinutes).toBe(120);
    expect(result.absenceMinutes).toBe(0);
  });

  it('does not take morning leave off twice when the person arrives after it', () => {
    const result = calculate(
      inputFor([punch('clock_in', '11:00'), punch('clock_out', '17:00')], {
        leave: leave([{ minutes: 180, startLocal: '08:00' }]),
      }),
    );

    expect(result.workedMinutes).toBe(330);
    expect(result.absenceMinutes).toBe(0);
  });

  it('places a half day from the shift start', () => {
    const result = calculate(
      inputFor([punch('clock_in', '12:00'), punch('clock_out', '17:00')], {
        leave: leave([{ minutes: 240, half: 'first' }]),
      }),
    );

    expect(result.workedMinutes).toBe(270);
    expect(result.absenceMinutes).toBe(0);
  });

  it('takes leave it cannot place off the day, as falling inside it', () => {
    const result = calculate(
      inputFor([punch('clock_in', '08:00'), punch('clock_out', '17:00')], {
        leave: leave([{ minutes: 60 }]),
      }),
    );

    expect(result.workedMinutes).toBe(450);
  });

  it('changes the digest when the leave moves', () => {
    const events = [punch('clock_in', '08:00'), punch('clock_out', '17:00')];
    const morning = calculate(
      inputFor(events, { leave: leave([{ minutes: 60, startLocal: '08:00' }]) }),
    );
    const evening = calculate(
      inputFor(events, { leave: leave([{ minutes: 60, startLocal: '16:00' }]) }),
    );

    expect(morning.inputsDigest).not.toBe(evening.inputsDigest);
  });

  it('keeps a forgotten last clock-out blocked after the person had clocked out (review H-1)', () => {
    const result = calculate(
      inputFor([
        punch('clock_in', '08:00'),
        punch('clock_out', '12:30'),
        punch('clock_in', '13:00'),
      ]),
    );

    expect(kinds(result)).toContain('missing_clock_out');
  });

  it('keeps a missing first clock-in blocked when a clock-in follows (review H-1)', () => {
    const result = calculate(
      inputFor([
        punch('clock_out', '12:30'),
        punch('clock_in', '13:00'),
        punch('clock_out', '17:00'),
      ]),
    );

    expect(kinds(result)).toContain('missing_clock_in');
  });

  it('places hourly leave after midnight on the next morning of a night shift (review M-1)', () => {
    const shift = shiftFor('22:00', '06:00');
    const result = calculate(
      inputFor([punch('clock_in', '22:00'), punch('clock_out', '06:00', '2026-05-05')], {
        expectation: { dayKind: 'working', zone: RIYADH, shift, segments: [] },
        leave: leave([{ minutes: 120, startLocal: '02:00' }]),
      }),
    );

    expect(result.workedMinutes).toBe(360);
    expect(result.overtimeCandidateMinutes).toBe(0);
    expect(result.leaveMinutes).toBe(120);
  });

  it('never takes more unplaced leave off than the day asked for (review L-1)', () => {
    const result = calculate(
      inputFor([punch('clock_in', '08:00'), punch('clock_out', '17:00')], {
        leave: { state: 'applied', minutes: 2000, pieces: [{ minutes: 2000 }] },
      }),
    );

    expect(result.workedMinutes).toBe(0);
    expect(result.leaveMinutes).toBe(510);
  });
});
