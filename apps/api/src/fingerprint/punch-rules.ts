import type { NearbyEvent } from './fingerprint-store.js';

/**
 * What a fingerprint punch becomes, decided without a database so every rule is tested on its own
 * (owner approved the connector design, 15 Dec 2026).
 *
 * **One punch kept.** Somebody who clocks in on the Munaxa Work app and then presses a finger on
 * the reader a minute later has clocked in once. The app's punch is already there when the reader's
 * arrives (the connector sends every few minutes), so the reader's is not recorded and the answer
 * says so (`merged`); Attendance shows the app's, with its own source.
 *
 * **In or out.** Most readers say which. Some only say "a finger was read": then the punch is the
 * opposite of the person's last live punch in the hours before it — out after an in, in otherwise.
 * A second read inside the merge window is a double press, never a clock-out a minute after the
 * clock-in.
 */

export const PUNCH_DIRECTIONS = ['in', 'out', 'break_start', 'break_end', 'unknown'] as const;
export type PunchDirection = (typeof PUNCH_DIRECTIONS)[number];

export type PunchKind = 'clock_in' | 'clock_out' | 'break_start' | 'break_end';

/** Five minutes either side: the reader's clock and the phone's rarely agree to the second. */
export const MERGE_WINDOW_SECONDS = 300;
/** How far back the last punch still says whether this one is an in or an out. */
export const DIRECTION_LOOKBACK_SECONDS = 20 * 60 * 60;

const KIND_OF: Readonly<Record<Exclude<PunchDirection, 'unknown'>, PunchKind>> = {
  in: 'clock_in',
  out: 'clock_out',
  break_start: 'break_start',
  break_end: 'break_end',
};

const OPENS: readonly string[] = ['clock_in', 'break_end'];

export type PunchDecision =
  | { readonly outcome: 'record'; readonly kind: PunchKind }
  | { readonly outcome: 'already' }
  | { readonly outcome: 'merged' };

const within = (event: NearbyEvent, at: Date, seconds: number): boolean =>
  Math.abs(event.occurred_at.getTime() - at.getTime()) <= seconds * 1000;

/**
 * Decides one punch from the employment's live punches around it (newest first, as the store
 * answers them).
 */
export const decidePunch = (
  punch: {
    readonly at: Date;
    readonly direction: PunchDirection;
    readonly device?: string | undefined;
  },
  nearby: readonly NearbyEvent[],
): PunchDecision => {
  const device = punch.device ?? '';
  // The same reading sent again (a lost answer, a re-sent batch): whatever it was recorded as.
  const same = nearby.some(
    (event) =>
      event.source === 'device' &&
      event.occurred_at.getTime() === punch.at.getTime() &&
      (event.device_reference ?? '') === device,
  );
  if (same) return { outcome: 'already' };

  if (punch.direction !== 'unknown') {
    const kind = KIND_OF[punch.direction];
    const twin = nearby.some(
      (event) =>
        event.kind === kind &&
        event.source !== 'device' &&
        within(event, punch.at, MERGE_WINDOW_SECONDS),
    );
    return twin ? { outcome: 'merged' } : { outcome: 'record', kind };
  }

  // No direction: any live punch a moment before or after is this same visit to the door.
  if (nearby.some((event) => within(event, punch.at, MERGE_WINDOW_SECONDS))) {
    return { outcome: 'merged' };
  }
  const before = nearby.find(
    (event) =>
      event.occurred_at.getTime() < punch.at.getTime() &&
      punch.at.getTime() - event.occurred_at.getTime() <= DIRECTION_LOOKBACK_SECONDS * 1000,
  );
  if (before?.kind === 'break_start') return { outcome: 'record', kind: 'break_end' };
  return {
    outcome: 'record',
    kind: before !== undefined && OPENS.includes(before.kind) ? 'clock_out' : 'clock_in',
  };
};
