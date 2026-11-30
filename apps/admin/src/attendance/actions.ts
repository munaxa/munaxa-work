'use server';

import { apiSend } from '../shell/api-write';
import { backOf } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * What the Attendance register can change, as the signed-in person (redesign step 3).
 *
 * One operation for now: recalculate the days whose inputs moved after they were calculated. It is
 * Attendance's own command behind its own permission (`attendance.recalculate`), idempotent and
 * bounded by the module, so pressing it twice does no harm and a large backlog is taken in turns.
 * The body names no employment or date, which tells the module to take the stale days in order.
 */
export const recalculateAttendance = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/attendance/recalculation', {});
  return finish(outcome, backOf(form), 'admin.result.attendanceRecalculated');
};
