import { describe, expect, it } from 'vitest';

import { expectedMinutesOf } from './shift-time.js';
import type { SegmentState, ShiftState } from './shift.js';

const shiftOf = (startLocal: string, endLocal: string, expectedMinutes: number): ShiftState =>
  ({ startLocal, endLocal, expectedMinutes }) as ShiftState;

let sequence = 0;
const segment = (
  kind: 'work' | 'break',
  startLocal: string,
  endLocal: string,
  paid = false,
): SegmentState => {
  sequence += 1;
  return { kind, startLocal, endLocal, paid, sequence } as SegmentState;
};

describe('expectedMinutesOf', () => {
  it('asks 8 hours of an 08:00-17:00 day whose work segments already leave out the break', () => {
    // How the admin's New shift lays it out (owner's full-month test, 17 Dec 2026).
    const day = shiftOf('08:00', '17:00', 540);
    expect(
      expectedMinutesOf(day, [
        segment('work', '08:00', '13:00'),
        segment('break', '13:00', '14:00'),
        segment('work', '14:00', '17:00'),
      ]),
    ).toBe(480);
  });

  it('takes an unpaid break off a single work segment that runs through it', () => {
    const day = shiftOf('08:00', '17:00', 540);
    expect(
      expectedMinutesOf(day, [
        segment('work', '08:00', '17:00'),
        segment('break', '13:00', '14:00'),
      ]),
    ).toBe(480);
  });

  it('keeps a paid break as working time', () => {
    const day = shiftOf('08:00', '17:00', 540);
    expect(
      expectedMinutesOf(day, [
        segment('work', '08:00', '17:00'),
        segment('break', '13:00', '14:00', true),
      ]),
    ).toBe(540);
  });

  it('takes the break off the span when the shift has no work segments', () => {
    const day = shiftOf('08:00', '17:00', 540);
    expect(expectedMinutesOf(day, [segment('break', '12:30', '13:00')])).toBe(510);
  });

  it('counts only the work halves of a split shift', () => {
    const split = shiftOf('08:00', '20:00', 720);
    expect(
      expectedMinutesOf(split, [
        segment('work', '08:00', '12:00'),
        segment('break', '12:00', '16:00'),
        segment('work', '16:00', '20:00'),
      ]),
    ).toBe(480);
  });

  it('works through midnight', () => {
    const night = shiftOf('22:00', '07:00', 540);
    expect(
      expectedMinutesOf(night, [
        segment('work', '22:00', '07:00'),
        segment('break', '02:00', '03:00'),
      ]),
    ).toBe(480);
  });

  it('keeps an authored figure', () => {
    const day = shiftOf('08:00', '17:00', 450);
    expect(expectedMinutesOf(day, [segment('work', '08:00', '17:00')])).toBe(450);
  });
});
