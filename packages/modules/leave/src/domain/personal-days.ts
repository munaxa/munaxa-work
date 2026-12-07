import { uuidV7 } from '@work/kernel';

import { requiredText } from './leave-aggregate.js';
import { accept, refuse, type LeaveResult } from './leave-rejection.js';
import { WORKING_DAY_MINUTES } from './leave-vocabulary.js';

/**
 * One person's own yearly days of a leave type (owner ask, 7 Dec 2026: "make the HR manager define
 * the rule with ability to adjust individual employee"). Set by HR with a note saying why; when the
 * year's days are given it is used instead of the years-of-service bands (`yearly-days.ts`), with
 * the same share for somebody who joined during the year. One open row per person and type;
 * setting again replaces it, clearing it goes back to the bands. A closed row stays, soft-deleted.
 */

export interface PersonalDaysState {
  readonly id: string;
  readonly tenantId: string;
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly minutesPerYear: number;
  readonly note: string;
  readonly setBy: string;
  readonly setAt: Date;
  readonly version: number;
}

export interface SetPersonalDays {
  readonly tenantId: string;
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly minutesPerYear: number;
  readonly note: string;
  readonly setBy: string;
}

/** A year of eight-hour working days (security review L-9): more is a typing mistake. */
const MAX_MINUTES = WORKING_DAY_MINUTES * 366;
const NOTE_LIMIT = 512;

export const setPersonalDays = (
  request: SetPersonalDays,
  at: Date,
): LeaveResult<PersonalDaysState> => {
  if (
    !Number.isInteger(request.minutesPerYear) ||
    request.minutesPerYear < 0 ||
    request.minutesPerYear > MAX_MINUTES
  ) {
    return refuse('minutes_out_of_range', { field: 'minutesPerYear' });
  }

  const note = requiredText(request.note, 'note', NOTE_LIMIT);

  if (!note.ok) return note;

  return accept({
    id: uuidV7(at.getTime()),
    tenantId: request.tenantId,
    employmentId: request.employmentId,
    leaveTypeId: request.leaveTypeId,
    minutesPerYear: request.minutesPerYear,
    note: note.value,
    setBy: request.setBy,
    setAt: at,
    version: 0,
  });
};
