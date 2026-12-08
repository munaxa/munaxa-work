import type { ReactNode } from 'react';
import { Button, Card } from '@munaxa/ui';
import type { LeaveRequestView } from '@work/leave/contracts';

import { TextAreaInput, InlineAction } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

import { decideLeaveRequest, unmakeLeaveRequest } from './actions';
import { stepsText } from './approval-steps';

/**
 * Deciding a leave request (C-2): approve or reject with an optional comment, and withdraw or cancel.
 *
 * Offered to somebody holding `leave.approve` while the request awaits a decision. Leave records the
 * signed-in person as the decider, refuses a person deciding their own request, and counts distinct
 * approvers against the policy; the version on the form means a decision made on a stale page is
 * refused rather than applied to a request that has changed since.
 */
const AWAITING = new Set(['submitted', 'pending_approval']);
const WITHDRAWABLE = new Set(['draft', 'submitted', 'pending_approval']);

const DecideForm = ({
  t,
  request,
  back,
}: {
  readonly t: Translate;
  readonly request: LeaveRequestView;
  readonly back: string;
}): ReactNode => (
  <form action={decideLeaveRequest} className="flex flex-col gap-3">
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="leaveRequestId" value={request.leaveRequestId} />
    <input type="hidden" name="expectedVersion" value={String(request.version)} />
    <TextAreaInput name="comment" label={t('admin.leaveDecision.comment')} />
    <div className="flex flex-wrap gap-2">
      <Button type="submit" name="decision" value="approved">
        {t('admin.leaveDecision.approve')}
      </Button>
      <Button type="submit" name="decision" value="rejected" variant="destructive">
        {t('admin.leaveDecision.reject')}
      </Button>
    </div>
  </form>
);

/** Withdrawing an undecided request, or cancelling an approved one. */
const Unmake = ({
  t,
  request,
  back,
  mode,
}: {
  readonly t: Translate;
  readonly request: LeaveRequestView;
  readonly back: string;
  readonly mode: 'withdraw' | 'cancel';
}): ReactNode => (
  <InlineAction
    action={unmakeLeaveRequest}
    back={back}
    fields={{
      leaveRequestId: request.leaveRequestId,
      mode,
      expectedVersion: String(request.version),
    }}
    label={t(mode === 'cancel' ? 'admin.leaveDecision.cancel' : 'admin.leaveDecision.withdraw')}
    variant={mode === 'cancel' ? 'destructive' : 'outline'}
  />
);

/** On a rule with steps, who decides now; HR decides here only on the HR step. */
const StepNote = ({
  t,
  awaiting,
  steps,
}: {
  readonly t: Translate;
  readonly awaiting: string | undefined;
  readonly steps: readonly string[] | undefined;
}): ReactNode =>
  awaiting === undefined ? null : (
    <p className="text-sm text-muted-foreground">
      {t('admin.leaveSteps.order').replace('{steps}', stepsText(t, steps))}{' '}
      {t('admin.leaveSteps.waitingFor').replace('{step}', t(`admin.leaveSteps.step.${awaiting}`))}
    </p>
  );

const abilitiesOf = (
  profile: SessionProfile | undefined,
  request: LeaveRequestView,
  awaiting: string | undefined,
): { readonly canDecide: boolean; readonly canWithdraw: boolean; readonly canCancel: boolean } => {
  const inTurn = awaiting === undefined || awaiting === 'hr';
  return {
    canDecide: holds(profile, 'leave.approve') && AWAITING.has(request.state) && inTurn,
    canWithdraw: holds(profile, 'leave.request') && WITHDRAWABLE.has(request.state),
    canCancel:
      holds(profile, 'leave.cancel') && (request.state === 'approved' || request.state === 'taken'),
  };
};

export const DecisionPanel = ({
  t,
  request,
  profile,
  back,
  awaiting,
  steps,
}: {
  readonly t: Translate;
  readonly request: LeaveRequestView;
  readonly profile: SessionProfile | undefined;
  readonly back: string;
  readonly awaiting?: string | undefined;
  readonly steps?: readonly string[] | undefined;
}): ReactNode => {
  const { canDecide, canWithdraw, canCancel } = abilitiesOf(profile, request, awaiting);
  if (!canDecide && !canWithdraw && !canCancel && awaiting === undefined) return null;
  const props = { t, request, back };

  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-lg font-medium">{t('admin.leaveDecision.title')}</h2>
      <StepNote t={t} awaiting={awaiting} steps={steps} />
      {canDecide ? <DecideForm {...props} /> : null}
      <div className="flex flex-wrap gap-2">
        {canWithdraw ? <Unmake {...props} mode="withdraw" /> : null}
        {canCancel ? <Unmake {...props} mode="cancel" /> : null}
      </div>
    </Card>
  );
};
