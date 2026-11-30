import type { ReactNode } from 'react';
import { Button, Card } from '@munaxa/ui';
import type { WorkflowInstanceDetailView } from '@work/workflow/contracts';

import { TextAreaInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

import { decideApproval } from './actions';

/**
 * Approve or reject (C-2), for a step that is waiting on the signed-in person.
 *
 * Offered for each awaiting step addressed to the person's own membership. Where nothing is
 * addressed to them but they hold `workflow.approval.decide` (somebody's cover, for instance), one
 * form is offered without naming a step and Workflow works out which step they may answer, or says
 * they may not.
 */
export const ApprovalDecision = ({
  t,
  detail,
  profile,
  back,
}: {
  readonly t: Translate;
  readonly detail: WorkflowInstanceDetailView;
  readonly profile: SessionProfile | undefined;
  readonly back: string;
}): ReactNode => {
  if (!holds(profile, 'workflow.approval.decide')) return null;
  if (detail.instance.status !== 'running' || detail.awaitingSteps.length === 0) return null;
  const mine = detail.awaitingSteps.filter(
    (step) => step.approverMembershipId === profile?.membershipId,
  );
  const targets = mine.length > 0 ? mine.map((step) => step.stepId) : [undefined];

  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-lg font-medium">{t('admin.approvalDecision.title')}</h2>
      {mine.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.approvalDecision.notAddressed')}</p>
      ) : null}
      {targets.map((stepId) => (
        <form key={stepId ?? 'any'} action={decideApproval} className="flex flex-col gap-3">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="instanceId" value={detail.instance.instanceId} />
          <input type="hidden" name="expectedVersion" value={String(detail.instance.version)} />
          {stepId === undefined ? null : <input type="hidden" name="stepId" value={stepId} />}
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
      ))}
    </Card>
  );
};
