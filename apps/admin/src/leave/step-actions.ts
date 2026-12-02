'use server';

import { apiSend } from '../shell/api-write';
import { backOf, defined, optionalNumber, optionalText, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';
import { stepsFrom } from './step-values';

/**
 * Who approves a leave rule's requests, in order, and the company doctor's decision (owner
 * decision, 2 Dec 2026). Leave decides who may: `leave.policy.publish` for the steps, which apply
 * to requests asked from now on, and `leave.approve-medical` for the doctor's step, only in turn.
 */

export const setLeaveApprovalSteps = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/leave/policies/${segment(form, 'leavePolicyId')}/approval-steps`,
    {
      approvalSteps: stepsFrom(form),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    },
  );
  return finish(outcome, backOf(form), 'admin.result.leaveStepsSet');
};

export const decideMedicalLeave = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/leave/approval-steps/company-doctor/requests/${segment(form, 'leaveRequestId')}/decision`,
    defined({
      decision: text(form, 'decision') === 'rejected' ? 'rejected' : 'approved',
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
      comment: optionalText(form, 'comment'),
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.leaveDecided');
};
