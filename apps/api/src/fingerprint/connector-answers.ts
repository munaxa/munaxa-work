import type { HandlerFailure } from '@work/kernel';

import type { PunchDirection } from './punch-rules.js';

/** What the fingerprint connector sends and is answered, on the Work side (15 Dec 2026). */

export interface ConnectorCaller {
  readonly tenantId: string;
  readonly keyId: string;
  readonly site: string;
  /** When the key was made, for the connector's Munaxa connection page. */
  readonly keyMadeAt?: string;
}

export interface IncomingPunch {
  /** The connector's own reference for the reading, echoed back so it can clear its queue. */
  readonly ref: string;
  readonly number: string;
  readonly at: Date;
  readonly direction: PunchDirection;
  readonly device?: string;
  readonly nameOnDevice?: string;
}

/**
 * `ignored`: the number is one HR chose to ignore (22 Dec 2026), so the connector may drop the
 * punch. Connectors from before that date finish any answer but `unmatched`, so they drop it too.
 */
export type PunchOutcome = 'recorded' | 'already' | 'merged' | 'unmatched' | 'ignored' | 'refused';

export interface PunchAnswer {
  readonly ref: string;
  readonly result: PunchOutcome;
  readonly reason?: string;
}

export interface NumberAnswer {
  readonly number: string;
  readonly matched: boolean;
  /** HR chose to ignore this number: not an employee, nothing to fix. */
  readonly ignored?: true;
  readonly employeeNumber?: string;
  readonly name?: Readonly<Record<string, string>>;
}

export const nameMap = (
  value: Record<string, unknown> | null,
): Record<string, string> | undefined => {
  if (value === null) return undefined;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] =>
      (entry[0] === 'en' || entry[0] === 'ar') && typeof entry[1] === 'string',
  );
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
};

/** Why Attendance refused a reading, short: the kind and the reason or the field it names. */
export const reasonOf = (error: HandlerFailure): string => {
  switch (error.kind) {
    case 'validation':
      return 'validation';
    case 'forbidden':
      return `forbidden:${error.permission}`.slice(0, 80);
    case 'not_found':
      return `not_found:${error.resource}`.slice(0, 80);
    case 'conflict':
    case 'rejected':
      return `${error.kind}:${error.reason}`.slice(0, 80);
  }
};

export const summarise = (answers: readonly PunchAnswer[]): Record<PunchOutcome, number> => {
  const counts: Record<PunchOutcome, number> = {
    recorded: 0,
    already: 0,
    merged: 0,
    unmatched: 0,
    ignored: 0,
    refused: 0,
  };
  for (const answer of answers) counts[answer.result] += 1;
  return counts;
};
