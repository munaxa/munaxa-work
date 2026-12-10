'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalText, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

/**
 * HR approving or rejecting an employee's request to fix a missed punch (owner, 10 Dec 2026).
 *
 * Attendance decides it under `attendance.correct.approve`: an approval writes the punch as a
 * correction (the original record is never edited), the day is worked out again, and the request
 * keeps who decided and when. Attendance refuses the person who asked and anybody deciding their
 * own day, whatever this page shows.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const decideCorrection = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const correctionId = text(form, 'correctionId');
  const expectedVersion = Number(text(form, 'version'));
  const decision = text(form, 'decision');
  const note = optionalText(form, 'note')?.slice(0, 1000);

  if (
    !UUID.test(correctionId) ||
    !Number.isInteger(expectedVersion) ||
    (decision !== 'approve' && decision !== 'reject')
  ) {
    return refuse(back, 'admin.correctionDecision.invalid');
  }
  const outcome = await apiSend(
    'POST',
    `/attendance/corrections/${encodeURIComponent(correctionId)}/decision`,
    {
      approve: decision === 'approve',
      expectedVersion,
      ...(note === undefined || note === '' ? {} : { note }),
    },
  );
  return finish(
    outcome,
    back,
    decision === 'approve'
      ? 'admin.correctionDecision.approved'
      : 'admin.correctionDecision.rejected',
  );
};
