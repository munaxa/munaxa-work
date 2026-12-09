import { uuidV7 } from '@work/kernel';

import { AttendancePolicy, type PolicyState } from './attendance-policy.js';
import { Shift, shiftSegment, type SegmentState, type ShiftState } from './shift.js';
import type { CalculationInput, Expectation } from './calculation.js';
import type { PairableEvent } from './pairing.js';
import { instantAt } from './zoned-time.js';

/** The inputs the calculation tests build on: one Riyadh day shift, a policy, and punches. */

export const TENANT = uuidV7();
export const NOW = new Date('2026-08-10T09:00:00Z');
export const RIYADH = 'Asia/Riyadh';

export const unwrap = <TValue>(result: {
  ok: boolean;
  value?: TValue;
  error?: unknown;
}): TValue => {
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.error)}`);
  return result.value as TValue;
};

export const policy = (overrides: Partial<PolicyState> = {}): PolicyState => ({
  ...unwrap(
    AttendancePolicy.define(
      {
        tenantId: TENANT,
        code: 'standard',
        name: { en: 'Standard', ar: 'قياسي' },
        effectiveFrom: '2026-01-01',
      },
      NOW,
    ),
  ).snapshot(),
  ...overrides,
});

export const shiftFor = (
  start: string,
  end: string,
  kind: ShiftState['kind'] = 'fixed',
): ShiftState =>
  unwrap(
    Shift.define(
      {
        tenantId: TENANT,
        code: 'day',
        name: { en: 'Day', ar: 'يوم' },
        kind,
        startLocal: start,
        endLocal: end,
        ...(kind === 'flexible' ? { flexWindowMinutes: 60 } : {}),
      },
      NOW,
    ),
  ).snapshot();

export const segmentsFor = (shiftId: string, paidBreak: boolean): readonly SegmentState[] => [
  unwrap(
    shiftSegment(
      {
        tenantId: TENANT,
        shiftId,
        sequence: 1,
        kind: 'work',
        startLocal: '08:00',
        endLocal: '17:00',
      },
      NOW,
    ),
  ),
  unwrap(
    shiftSegment(
      {
        tenantId: TENANT,
        shiftId,
        sequence: 2,
        kind: 'break',
        startLocal: '12:00',
        endLocal: '12:30',
        paid: paidBreak,
      },
      NOW,
    ),
  ),
];

export const inputFor = (
  events: readonly PairableEvent[],
  overrides: Partial<CalculationInput> = {},
): CalculationInput => {
  const shift = shiftFor('08:00', '17:00');
  const expectation: Expectation = {
    dayKind: 'working',
    zone: RIYADH,
    shift,
    segments: segmentsFor(shift.id, false),
    scheduleId: 'schedule-1',
    scheduleVersion: 1,
  };

  return {
    attendanceDate: '2026-05-04',
    events,
    expectation,
    policy: policy(),
    leave: { state: 'unknown', minutes: 0 },
    wasApproved: false,
    ...overrides,
  };
};

export const punch = (
  kind: PairableEvent['kind'],
  time: string,
  date = '2026-05-04',
): PairableEvent => ({
  id: `${kind}-${time}`,
  kind,
  occurredAt: instantAt(date, time, RIYADH),
});
