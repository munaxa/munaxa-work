import { uuidV7 } from '@work/kernel';

import { requiredText } from './leave-aggregate.js';
import { accept, refuse, type LeaveResult } from './leave-rejection.js';
import { MINUTES_IN_DAY } from './leave-vocabulary.js';

/**
 * Leave taken ahead: HR opening part of next year's leave for one person (owner ask, 7 Dec 2026).
 *
 * "Reem had 1 day left and she was able to submit 3 days from next year's leave. She should not be
 * able to use next year's leave unless the HR officer opens her quota." So a leave type whose days
 * come from a balance refuses a request bigger than what is left, and the one way past that is an
 * HR officer opening some days ahead **for that person and that leave type**, with a note saying why.
 *
 * The days opened are a floor below zero, not a credit: nothing is written to the ledger, so the
 * balance still shows the deficit honestly and next year's grant pays it back. One open allowance
 * per person and type; opening again replaces it, and closing it ends it. A closed row stays
 * (soft-deleted) so the history of who opened what survives. An allowance also ends by itself after
 * 31 December of the year it was opened (security review L-4), when the new year's grant arrives:
 * a forgotten one cannot keep letting somebody go below zero for ever. HR opens it again if needed.
 */

/** The last day an allowance opened at this instant counts. */
export const advanceEndsOn = (at: Date): string => `${String(at.getUTCFullYear())}-12-31`;

/** Whether an allowance still counts on this ISO date. */
export const advanceLive = (state: AdvanceState, today: string): boolean => state.endsOn >= today;

export interface AdvanceState {
  readonly id: string;
  readonly tenantId: string;
  readonly employmentId: string;
  readonly leaveTypeId: string;
  /** How far below zero this person's balance of this type may go. Positive. */
  readonly allowedMinutes: number;
  readonly note: string;
  readonly openedBy: string;
  readonly openedAt: Date;
  /** Last day (ISO date) the allowance counts: 31 December of the year it was opened. */
  readonly endsOn: string;
  readonly version: number;
}

export interface OpenAdvance {
  readonly tenantId: string;
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly allowedMinutes: number;
  readonly note: string;
  readonly openedBy: string;
}

/** A year of days is the most anybody can be let take ahead; more is a typing mistake. */
const MAX_ADVANCE_MINUTES = MINUTES_IN_DAY * 366;
const NOTE_LIMIT = 512;

export const openAdvance = (request: OpenAdvance, at: Date): LeaveResult<AdvanceState> => {
  if (
    !Number.isInteger(request.allowedMinutes) ||
    request.allowedMinutes <= 0 ||
    request.allowedMinutes > MAX_ADVANCE_MINUTES
  ) {
    return refuse('minutes_out_of_range', { field: 'allowedMinutes' });
  }

  const note = requiredText(request.note, 'note', NOTE_LIMIT);

  if (!note.ok) return note;

  return accept({
    id: uuidV7(at.getTime()),
    tenantId: request.tenantId,
    employmentId: request.employmentId,
    leaveTypeId: request.leaveTypeId,
    allowedMinutes: request.allowedMinutes,
    note: note.value,
    openedBy: request.openedBy,
    openedAt: at,
    endsOn: advanceEndsOn(at),
    version: 0,
  });
};
