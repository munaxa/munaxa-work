import type { ReactNode } from 'react';
import { CancelChange } from '../shell/cancel-change';
import { Button, Card } from '@munaxa/ui';
import type { LeavePolicyView, LeaveRequestView } from '@work/leave/contracts';

import { FieldRow, SelectInput, TextAreaInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { LeaveFiles } from './file-links';
import { decideMedicalLeave, setLeaveApprovalSteps } from './step-actions';
import { APPROVAL_STEPS, STEP_FIELDS, type ApprovalStep } from './step-values';

/**
 * Ordered leave approval steps on the admin screens (owner decision, 2 Dec 2026).
 *
 * - On a leave rule: who approves, in order (direct manager, HR officer, company doctor), set when
 *   the rule is made and changeable afterwards for requests asked from then on.
 * - The company doctor's queue: the requests waiting on the doctor, with the employee's note, and
 *   Approve or Reject for that step. HR's queue lists what waits on HR, opening each request.
 */

/** "Direct manager, then HR officer". */
export const stepsText = (t: Translate, steps: readonly string[] | undefined): string =>
  (steps ?? []).map((step) => t(`admin.leaveSteps.step.${step}`)).join(t('admin.leaveSteps.then'));

/** Three selects, in order; a blank one is skipped. */
export const StepFields = ({
  t,
  steps,
}: {
  readonly t: Translate;
  readonly steps: readonly string[];
}): ReactNode => {
  const choices = APPROVAL_STEPS.map((step) => ({
    value: step,
    label: t(`admin.leaveSteps.step.${step}`),
  }));
  return (
    <FieldRow>
      {STEP_FIELDS.map((field, index) => (
        <SelectInput
          key={field}
          name={field}
          label={t(index === 0 ? 'admin.leaveSteps.first' : 'admin.leaveSteps.next')}
          choices={choices}
          required={index === 0}
          placeholder={t(index === 0 ? 'admin.form.choose' : 'admin.leaveSteps.none')}
          {...(steps[index] === undefined ? {} : { defaultValue: steps[index] })}
        />
      ))}
    </FieldRow>
  );
};

/** A rule's steps, and the form that changes them. */
export const PolicySteps = ({
  t,
  back,
  policy,
  canChange,
  label,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly policy: LeavePolicyView;
  readonly canChange: boolean;
  /** The words on the opener, where the steps are already shown beside it (17 Dec 2026). */
  readonly label?: string;
}): ReactNode => {
  const steps = policy.approvalSteps ?? [];
  const summary =
    steps.length === 0
      ? t('admin.leaveSteps.anyApprover').replace('{count}', String(policy.approvalsRequired))
      : stepsText(t, steps);
  if (!canChange || policy.status === 'superseded') {
    return label === undefined ? <span className="text-muted-foreground">{summary}</span> : null;
  }
  return (
    <details className="w-full text-sm">
      <summary className="cursor-pointer text-muted-foreground">
        {label ?? t('admin.leaveSteps.summary').replace('{steps}', summary)}
      </summary>
      <form action={setLeaveApprovalSteps} className="mt-2 flex flex-col gap-2">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="leavePolicyId" value={policy.leavePolicyId} />
        <input type="hidden" name="expectedVersion" value={String(policy.version)} />
        <StepFields t={t} steps={steps.length === 0 ? ['line_manager', 'hr'] : steps} />
        <p className="text-xs text-muted-foreground">{t('admin.leaveSteps.changeHint')}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm">
            {t('admin.leaveSteps.save')}
          </Button>
          <CancelChange label={t('admin.confirmDelete.cancel')} />
        </div>
      </form>
    </details>
  );
};

export interface StepQueueItem {
  readonly request: LeaveRequestView;
  readonly leaveTypeName?: Readonly<Record<string, string>>;
  readonly employee?: {
    readonly employmentNumber?: string;
    readonly name?: Readonly<Record<string, string>>;
  };
}

const nameOf = (item: StepQueueItem, language: Language): string | undefined => {
  const name = item.employee?.name;
  return name?.[language] ?? name?.['en'] ?? name?.['ar'];
};

const whoAsked = (item: StepQueueItem, language: Language, fallback: string): string => {
  const shown = nameOf(item, language);
  const number = item.employee?.employmentNumber;
  if (shown === undefined) return number ?? fallback;
  return number === undefined ? shown : `${shown} (${number})`;
};

const DoctorDecision = ({
  t,
  back,
  request,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly request: LeaveRequestView;
}): ReactNode => (
  <form action={decideMedicalLeave} className="flex flex-col gap-2">
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="leaveRequestId" value={request.leaveRequestId} />
    <input type="hidden" name="expectedVersion" value={String(request.version)} />
    <TextAreaInput
      name="comment"
      label={t('admin.leaveDecision.comment')}
      hint={t('admin.leaveSteps.doctorCommentHint')}
    />
    <div className="flex flex-wrap gap-2">
      <Button type="submit" name="decision" value="approved" size="sm">
        {t('admin.leaveDecision.approve')}
      </Button>
      <Button type="submit" name="decision" value="rejected" variant="destructive" size="sm">
        {t('admin.leaveDecision.reject')}
      </Button>
    </div>
  </form>
);

const QueueEntry = ({
  t,
  language,
  back,
  item,
  step,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly item: StepQueueItem;
  readonly step: ApprovalStep;
}): ReactNode => {
  const { request } = item;
  const typeName = item.leaveTypeName?.[language] ?? item.leaveTypeName?.['en'] ?? '';
  const href = `/leave/requests/${encodeURIComponent(request.leaveRequestId)}?lang=${language}`;
  return (
    <li className="flex flex-col gap-2 border-b border-border pb-3 text-sm last:border-0">
      <span className="font-medium">{whoAsked(item, language, t('admin.leaveSteps.someone'))}</span>
      <span>
        {typeName} · {request.fromDate} – {request.toDate}
      </span>
      {step === 'company_doctor' ? (
        <>
          {request.justification === undefined ? null : (
            <span className="text-muted-foreground">
              {t('admin.leaveSteps.note')} {request.justification}
            </span>
          )}
          {request.hasDocument === true ? (
            <LeaveFiles
              className="underline underline-offset-4"
              listPath={`/leave/approval-steps/company-doctor/requests/${encodeURIComponent(request.leaveRequestId)}/documents`}
              href={`/leave/doctor/${encodeURIComponent(request.leaveRequestId)}/document`}
              label={t('admin.leaveDocument.open')}
            />
          ) : null}
          <DoctorDecision t={t} back={back} request={request} />
        </>
      ) : (
        <a className="underline underline-offset-4" href={href}>
          {t('admin.leaveSteps.open')}
        </a>
      )}
    </li>
  );
};

/** What waits on the doctor's step or on HR's, earliest leave first. */
export const StepQueue = ({
  items,
  step,
  ...rest
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly items: readonly StepQueueItem[];
  readonly step: ApprovalStep;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{rest.t(`admin.leaveSteps.queue.${step}`)}</h2>
    {items.length === 0 ? (
      <p className="text-sm text-muted-foreground">{rest.t('admin.leaveSteps.queueEmpty')}</p>
    ) : (
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <QueueEntry key={item.request.leaveRequestId} {...rest} item={item} step={step} />
        ))}
      </ul>
    )}
  </Card>
);
