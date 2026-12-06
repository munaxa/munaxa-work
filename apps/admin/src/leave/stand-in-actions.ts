'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * An approver's stand-in (owner ask and decision, 6 Dec 2026: HR or the admin set it, with dates;
 * approvers do not set their own). Identity decides who may, through `identity.approval-cover.manage`,
 * and keeps the record; these only pass the form on as the signed-in person.
 */

export const arrangeStandIn = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/identity/approval-covers', {
    approverEmploymentId: text(form, 'approverEmploymentId'),
    standInEmploymentId: text(form, 'standInEmploymentId'),
    fromDate: text(form, 'fromDate'),
    toDate: text(form, 'toDate'),
    reason: text(form, 'reason'),
  });
  return finish(outcome, backOf(form), 'admin.result.standInSet');
};

export const withdrawStandIn = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'DELETE',
    `/identity/approval-covers/${segment(form, 'delegationId')}`,
    {
      reason: text(form, 'reason') || 'Withdrawn by HR',
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    },
  );
  return finish(outcome, backOf(form), 'admin.result.standInWithdrawn');
};
