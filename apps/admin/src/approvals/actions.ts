'use server';

import { apiSend } from '../shell/api-write';
import { backOf, defined, optionalNumber, optionalText, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * Answering an approval from the Approvals screen (C-2).
 *
 * Workflow decides whether the signed-in person may answer this step (they are its approver, or it
 * was delegated to them), refuses a stale answer by version, and records the person as the decider.
 * The screen sends the answer and reports what Workflow said.
 */
export const decideApproval = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/workflow/approvals/${segment(form, 'instanceId')}/decision`,
    defined({
      decision: text(form, 'decision') === 'rejected' ? 'rejected' : 'approved',
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
      stepId: optionalText(form, 'stepId'),
      comment: optionalText(form, 'comment'),
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.approvalDecided');
};
