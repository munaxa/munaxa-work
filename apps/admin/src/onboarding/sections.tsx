import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { OnboardingView, PlanView, TaskView } from '@work/onboarding/contracts';

import { BilingualInput, FormCard, InlineAction } from '../shell/form-kit';

import { textIn, type Language } from './locale';
import type { AwaitingEmployment } from './api';
import { advanceOnboarding, createPlan, finishTask, startOnboarding } from './onboarding-actions';

/**
 * The sections of the onboarding screen, one component each.
 *
 * **Names, not identifiers** (owner test 10 Dec 2026: "onboarding lists UUIDs"). A joiner is shown
 * by name and employee number from Employment's own read, and a checklist by its name; nothing is
 * stored here, so a corrected name shows at once.
 *
 * **HR acts here** (owner, 10 Dec 2026: "Build hiring"): start a joiner's onboarding with a
 * checklist, move it to its next stage, tick a late task off, and add a checklist. Every button is
 * a write the API checks again.
 *
 * **It shows what is waiting to be reconciled.** An employment with no onboarding is usually a hire
 * event that was never delivered, so it is listed with a Start button beside it.
 */

export type Translate = (key: string) => string;

interface SectionProps {
  readonly t: Translate;
  readonly language: Language;
}

/** Who a job belongs to, by name and employee number, from the jobs list the page read. */
export type JobNames = ReadonlyMap<string, string>;

const nameOf = (names: JobNames, employmentId: string, t: Translate): string =>
  names.get(employmentId) ?? t('admin.onboarding.unknownJoiner');

const NEXT: Readonly<Record<string, string>> = {
  draft: 'admin.onboarding.toPreboarding',
  preboarding: 'admin.onboarding.toStarted',
  in_progress: 'admin.onboarding.toCompleted',
};

const JoinerRow = ({
  t,
  language,
  onboarding,
  names,
  planNames,
  back,
}: SectionProps & {
  readonly onboarding: OnboardingView;
  readonly names: JobNames;
  readonly planNames: ReadonlyMap<string, string>;
  readonly back: string;
}): ReactNode => {
  const next = NEXT[onboarding.state];
  return (
    <li className="flex flex-wrap items-center gap-3">
      <a
        className="font-medium underline-offset-4 hover:underline"
        href={`/onboarding/${onboarding.onboardingId}?lang=${language}`}
      >
        {nameOf(names, onboarding.employmentId, t)}
      </a>
      <span className="opacity-70">{t(`onboarding.state.${onboarding.state}`)}</span>
      <span className="opacity-70">
        {t('onboarding.label.plannedStart')}: {onboarding.plannedStartOn}
      </span>
      <span className="opacity-50">
        {onboarding.planId === undefined
          ? t('onboarding.label.noPlan')
          : (planNames.get(onboarding.planId) ?? t('onboarding.label.plan'))}
      </span>
      {next === undefined ? null : (
        <InlineAction
          action={advanceOnboarding}
          back={back}
          fields={{
            onboardingId: onboarding.onboardingId,
            state: onboarding.state,
            expectedVersion: String(onboarding.version),
          }}
          label={t(next)}
        />
      )}
    </li>
  );
};

export const OnboardingsSection = ({
  t,
  language,
  onboardings,
  unavailable,
  names,
  planNames,
  back,
}: SectionProps & {
  readonly onboardings: readonly OnboardingView[];
  readonly unavailable: boolean;
  readonly names: JobNames;
  readonly planNames: ReadonlyMap<string, string>;
  readonly back: string;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{t('onboarding.label.joiners')}</h2>

    {unavailable ? (
      <p className="text-sm opacity-70">{t('onboarding.label.unavailable')}</p>
    ) : onboardings.length === 0 ? (
      <p className="text-sm opacity-70">{t('onboarding.label.empty')}</p>
    ) : (
      <ul className="flex flex-col gap-2 text-sm">
        {onboardings.map((onboarding) => (
          <JoinerRow
            key={onboarding.onboardingId}
            t={t}
            language={language}
            onboarding={onboarding}
            names={names}
            planNames={planNames}
            back={back}
          />
        ))}
      </ul>
    )}
  </Card>
);

/** The checklists HR has made, each opening its own page, and the form for a new one. */
export const PlansSection = ({
  t,
  language,
  plans,
  back,
  canManage,
}: SectionProps & {
  readonly plans: readonly PlanView[];
  readonly back: string;
  readonly canManage: boolean;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{t('onboarding.label.plans')}</h2>

    {plans.length === 0 ? (
      <p className="text-sm opacity-70">{t('onboarding.label.noPlansConfigured')}</p>
    ) : (
      <ul className="flex flex-col gap-2 text-sm">
        {plans.map((plan) => (
          <li key={plan.planId} className="flex flex-wrap gap-3">
            <a
              className="font-medium underline-offset-4 hover:underline"
              href={`/onboarding/plans/${plan.planId}?lang=${language}`}
            >
              {textIn(plan.name, language)}
            </a>
            <span className="opacity-70">{t(`onboarding.planStatus.${plan.status}`)}</span>
          </li>
        ))}
      </ul>
    )}
    {canManage ? (
      <FormCard
        title={t('admin.onboarding.newPlan')}
        description={t('admin.onboarding.newPlanLead')}
        action={createPlan}
        back={back}
        submitLabel={t('admin.onboarding.savePlan')}
      >
        <input type="hidden" name="lang" value={language} />
        <BilingualInput name="name" label={t('admin.onboarding.planName')} language={language} />
      </FormCard>
    ) : null}
  </Card>
);

/** Late tasks, with who they are for and the two ways to finish one. */
export const OverdueSection = ({
  t,
  language,
  overdue,
  joinerOf,
  back,
}: SectionProps & {
  readonly overdue: readonly TaskView[];
  /** The joiner's name for each onboarding. */
  readonly joinerOf: ReadonlyMap<string, string>;
  readonly back: string;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{t('onboarding.label.overdue')}</h2>

    {overdue.length === 0 ? (
      <p className="text-sm opacity-70">{t('onboarding.label.empty')}</p>
    ) : (
      <ul className="flex flex-col gap-2 text-sm">
        {overdue.map((task) => (
          <TaskRow
            key={task.taskId}
            t={t}
            language={language}
            task={task}
            back={back}
            who={joinerOf.get(task.onboardingId)}
          />
        ))}
      </ul>
    )}
  </Card>
);

const OPEN_TASK = new Set(['pending', 'blocked', 'in_progress']);

/** One task: what, who does it, when it is due, and Done / Not needed while it is open. */
export const TaskRow = ({
  t,
  language,
  task,
  back,
  who,
}: SectionProps & {
  readonly task: TaskView;
  readonly back: string;
  readonly who?: string | undefined;
}): ReactNode => {
  const fields = { taskId: task.taskId, expectedVersion: String(task.version) };
  return (
    <li className="flex flex-wrap items-center gap-3">
      <span className="font-medium">{textIn(task.title, language)}</span>
      {who === undefined ? null : <span>{who}</span>}
      <span className="opacity-70">{t(`onboarding.ownerKind.${task.ownerKind}`)}</span>
      <span className="opacity-70">
        {t('onboarding.label.dueOn')}: {task.dueOn ?? '—'}
      </span>
      <span className="opacity-50">{t(`onboarding.taskStatus.${task.status}`)}</span>
      {OPEN_TASK.has(task.status) ? (
        <>
          <InlineAction
            action={finishTask}
            back={back}
            fields={fields}
            label={t('admin.onboarding.done')}
            variant="default"
          />
          <InlineAction
            action={finishTask}
            back={back}
            fields={{ ...fields, waive: 'on' }}
            label={t('admin.onboarding.notNeeded')}
          />
        </>
      ) : null}
    </li>
  );
};

/** Jobs with no onboarding yet, each with a Start button and a checklist to start it with. */
export const AwaitingSection = ({
  t,
  awaiting,
  names,
  plans,
  back,
  language,
}: SectionProps & {
  readonly awaiting: readonly AwaitingEmployment[];
  readonly names: JobNames;
  readonly plans: readonly PlanView[];
  readonly back: string;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{t('onboarding.label.awaiting')}</h2>
    <p className="text-sm opacity-70">{t('admin.onboarding.awaitingLead')}</p>

    {awaiting.length === 0 ? (
      <p className="text-sm opacity-70">{t('onboarding.label.empty')}</p>
    ) : (
      <ul className="flex flex-col gap-2 text-sm">
        {awaiting.map((employment) => (
          <li key={employment.employmentId} className="flex flex-wrap items-center gap-3">
            <span className="font-medium">{nameOf(names, employment.employmentId, t)}</span>
            <span className="opacity-50">{employment.startDate}</span>
            <form action={startOnboarding} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="back" value={back} />
              <input type="hidden" name="employmentId" value={employment.employmentId} />
              <select
                name="planId"
                aria-label={t('onboarding.label.plan')}
                className="h-8 rounded-lg border border-border bg-background px-2 text-sm"
              >
                <option value="">{t('admin.onboarding.noChecklist')}</option>
                {plans
                  .filter((plan) => plan.status === 'active')
                  .map((plan) => (
                    <option key={plan.planId} value={plan.planId}>
                      {textIn(plan.name, language)}
                    </option>
                  ))}
              </select>
              <button
                type="submit"
                className="h-8 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted"
              >
                {t('admin.onboarding.start')}
              </button>
            </form>
          </li>
        ))}
      </ul>
    )}
  </Card>
);
