import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import { recordTimeEvent } from './time-event.js';

/**
 * A reading a keyed fingerprint reader stored and the connector sent later (owner, 15 Dec 2026:
 * a registered, keyed device is trusted for when the finger was read). It keeps its own time for
 * sixty-two days; anything else stays on the policy's backlog.
 */

const base = {
  tenantId: uuidV7(),
  employmentId: uuidV7(),
  kind: 'clock_in' as const,
  source: 'device' as const,
  zone: 'Asia/Amman',
  attendanceDate: '2026-12-01',
  clockSkewToleranceSeconds: 300,
  capturedOffline: true,
  reportedAt: new Date('2026-12-01T05:00:00Z'),
  receivedAt: new Date('2026-12-15T09:00:00Z'),
};

describe('a keyed fingerprint reading sent late', () => {
  it('keeps its own time two weeks later', () => {
    const recorded = recordTimeEvent({ ...base, keyedDevice: true });
    expect(recorded.ok && recorded.value.occurredAt).toStrictEqual(base.reportedAt);
  });

  it('is refused by name past sixty-two days', () => {
    const recorded = recordTimeEvent({
      ...base,
      keyedDevice: true,
      receivedAt: new Date('2027-02-15T09:00:00Z'),
    });
    expect(recorded.ok).toBe(false);
  });

  it('gives nothing to a device punch without the key, or to another source', () => {
    expect(recordTimeEvent(base).ok).toBe(false);
    expect(recordTimeEvent({ ...base, source: 'mobile', keyedDevice: true }).ok).toBe(false);
    expect(recordTimeEvent({ ...base, source: 'import', keyedDevice: true }).ok).toBe(false);
  });
});
