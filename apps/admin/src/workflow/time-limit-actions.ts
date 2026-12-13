'use server';

import { apiSend } from '../shell/api-write';
import { backOf, flag, optionalNumber, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * A flow's step time limit (owner, 13 Dec 2026), set or removed from Approval workflows. Leave
 * decides who may (`leave.policy.manage`) and checks the flow is this company's; this only carries
 * the form. Hours or days, sent as whole hours.
 */
export const setStepTimeLimit = async (form: FormData): Promise<void> => {
  const kind = text(form, 'subjectKind') === 'claim_type' ? 'claim_type' : 'leave_type';
  const count = optionalNumber(form, 'count');
  const hours =
    flag(form, 'remove') || count === undefined
      ? null
      : Math.round(count) * (text(form, 'unit') === 'days' ? 24 : 1);
  const outcome = await apiSend(
    'PUT',
    `/leave/step-time-limits/${kind}/${segment(form, 'subjectId')}`,
    { hours },
  );
  return finish(outcome, backOf(form), 'admin.result.timeLimitSet');
};
