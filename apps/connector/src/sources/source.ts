import type { RawReading } from '../normalize.js';

/**
 * What every source of punches can do. Implementations read only: a database source runs every
 * statement inside a transaction it always rolls back, and an own query must be a single SELECT.
 */

export interface DeviceUserRow {
  readonly number: unknown;
  readonly name?: unknown;
}

export interface SourceTest {
  /** How many punches there are, when the source can say. */
  readonly count?: number;
  /** The newest punches, newest first (at most three). */
  readonly latest: readonly RawReading[];
}

export interface Source {
  /** Whether a `Date` it hands over is a wall-clock time rather than an instant. */
  readonly wallClockDates: boolean;
  /** Readings from `from` (inclusive) to `until` (exclusive), both instants, oldest first. */
  read(from: Date, until: Date): Promise<readonly RawReading[]>;
  /** The people enrolled on the devices, for the Employees check. */
  users(): Promise<readonly DeviceUserRow[]>;
  test(): Promise<SourceTest>;
  close(): Promise<void>;
}

/** The most rows one read takes, so a mistaken query cannot fill the computer's memory. */
export const MAX_ROWS = 50_000;

export class SourceError extends Error {
  public constructor(
    /** A key into the settings page's messages, never a driver's text alone. */
    public readonly key: string,
    public readonly detail?: string,
  ) {
    super(detail === undefined ? key : `${key}: ${detail}`);
  }
}
