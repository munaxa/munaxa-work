import { createHash } from 'node:crypto';

import type { CalculationInput } from './calculation-types.js';
import { live } from './pairing.js';

/**
 * A fingerprint of everything the calculation read.
 *
 * Two things depend on it. **Reproducibility**: the same digest and the same version must give the
 * same result, and a test asserts it. **Staleness**: a day whose digest would differ is a day whose
 * inputs moved, which is how recalculation is found by asking rather than by being told (ADR-0053).
 * The version is part of it (audit M), so a change to the rules reads as a change to the inputs.
 */
export const digestOf = (input: CalculationInput, version: number): string => {
  const parts = [
    `v${version}`,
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
