import { describe, expect, it } from 'vitest';

import type { NearbyEvent } from './fingerprint-store.js';
import { decidePunch } from './punch-rules.js';

/**
 * What a fingerprint reading becomes (owner approved the connector design, 15 Dec 2026): one punch
 * kept when the app already has it, in or out from the reader or from the last punch, and a
 * re-sent reading never recorded twice.
 */

const at = (time: string): Date => new Date(`2026-12-15T${time}:00Z`);

const event = (
  kind: string,
  time: string,
  source = 'mobile',
  device: string | null = null,
): NearbyEvent => ({ kind, source, occurred_at: at(time), device_reference: device });

describe('a fingerprint reading', () => {
  it('is recorded as the reader says when nothing is near it', () => {
    expect(decidePunch({ at: at('08:00'), direction: 'in', device: 'Gate' }, [])).toStrictEqual({
      outcome: 'record',
      kind: 'clock_in',
    });
    expect(decidePunch({ at: at('17:00'), direction: 'out', device: undefined }, [])).toStrictEqual(
      { outcome: 'record', kind: 'clock_out' },
    );
  });

  it('is the same reading again when the reader, the time and the device are the same', () => {
    const recorded = event('clock_in', '08:00', 'device', 'Gate');
    expect(
      decidePunch({ at: at('08:00'), direction: 'unknown', device: 'Gate' }, [recorded]),
    ).toStrictEqual({
      outcome: 'already',
    });
  });

  it('merges with the app punch of the same kind within five minutes', () => {
    const app = event('clock_in', '07:58');
    expect(decidePunch({ at: at('08:02'), direction: 'in', device: 'Gate' }, [app])).toStrictEqual({
      outcome: 'merged',
    });
  });

  it('does not merge with an app punch of the other kind, or one further away', () => {
    expect(
      decidePunch({ at: at('08:02'), direction: 'in', device: 'Gate' }, [
        event('clock_out', '08:00'),
      ]),
    ).toStrictEqual({ outcome: 'record', kind: 'clock_in' });
    expect(
      decidePunch({ at: at('08:10'), direction: 'in', device: 'Gate' }, [
        event('clock_in', '08:00'),
      ]),
    ).toStrictEqual({ outcome: 'record', kind: 'clock_in' });
  });

  it('without a direction, is out after an in and in otherwise', () => {
    const morning = [event('clock_in', '08:00', 'device', 'Gate')];
    expect(
      decidePunch({ at: at('17:00'), direction: 'unknown', device: 'Gate' }, morning),
    ).toStrictEqual({
      outcome: 'record',
      kind: 'clock_out',
    });
    expect(
      decidePunch({ at: at('08:00'), direction: 'unknown', device: 'Gate' }, []),
    ).toStrictEqual({
      outcome: 'record',
      kind: 'clock_in',
    });
    const left = [event('clock_out', '12:00', 'device', 'Gate')];
    expect(
      decidePunch({ at: at('13:00'), direction: 'unknown', device: 'Gate' }, left),
    ).toStrictEqual({
      outcome: 'record',
      kind: 'clock_in',
    });
  });

  it('without a direction, a second press a moment later is the same visit, not a clock-out', () => {
    const first = [event('clock_in', '08:00', 'device', 'Gate')];
    expect(
      decidePunch({ at: at('08:01'), direction: 'unknown', device: 'Gate' }, first),
    ).toStrictEqual({
      outcome: 'merged',
    });
  });

  it('without a direction, ends a break that was started', () => {
    const onBreak = [event('break_start', '12:00')];
    expect(
      decidePunch({ at: at('12:45'), direction: 'unknown', device: 'Gate' }, onBreak),
    ).toStrictEqual({
      outcome: 'record',
      kind: 'break_end',
    });
  });
});
