import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { PlanSnapshot, TaskTemplateView } from '@work/onboarding/contracts';

import {
  BilingualInput,
  FieldRow,
  FormCard,
  InlineAction,
  SelectInput,
  TextInput,
} from '../shell/form-kit';

import { ConfirmDelete } from '../shell/confirm-delete';
import { textIn, type Language } from './locale';
import { addTask, draftPlanVersion, publishPlanVersion, removeTask } from './onboarding-actions';
import { TASK_KINDS, TASK_OWNERS } from './task-template';

/**
 * One checklist and its tasks (owner, 10 Dec 2026: "Build hiring"). Tasks are added to a draft;
 * publishing it gives the tasks to every joiner started with the checklist from then on. A
 * published checklist never changes, so changing it starts a new draft from its tasks.
 */

type Translate = (key: string) => string;

interface EditorProps {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly snapshot: PlanSnapshot;
}

const ownerLabel = (t: Translate, template: TaskTemplateView): string =>
  template.ownerKind === 'role'
    ? t('admin.onboarding.owners.hr')
    : t(`onboarding.ownerKind.${template.ownerKind}`);

const TaskList = ({
  t,
  language,
  back,
  templates,
  editable,
}: Omit<EditorProps, 'snapshot'> & {
  readonly templates: readonly TaskTemplateView[];
  readonly editable: boolean;
}): ReactNode =>
  templates.length === 0 ? (
    <p className="text-sm opacity-70">{t('admin.onboarding.noTasks')}</p>
  ) : (
    <ol className="flex flex-col gap-2 text-sm">
      {[...templates]
        .sort((a, b) => a.sequence - b.sequence)
        .map((template) => (
          <li key={template.templateId} className="flex flex-wrap items-center gap-3">
            <span className="font-medium">{textIn(template.title, language)}</span>
            <span className="opacity-70">{t(`onboarding.taskKind.${template.kind}`)}</span>
            <span className="opacity-70">{ownerLabel(t, template)}</span>
            <span className="opacity-50">
              {t('admin.onboarding.daysFromStart')}: {template.dueOffsetDays}
            </span>
            {editable ? (
              <ConfirmDelete
                action={removeTask}
                fields={{ back, planVersionId: template.planVersionId, code: template.code }}
                label={t('admin.onboarding.remove')}
                title={t('admin.confirmDelete.taskTitle')}
                message={t('admin.confirmDelete.taskMessage')}
                confirm={t('admin.confirmDelete.yes')}
                cancel={t('admin.confirmDelete.cancel')}
              />
            ) : null}
          </li>
        ))}
    </ol>
  );

const AddTaskForm = ({
  t,
  language,
  back,
  planId,
  planVersionId,
}: Omit<EditorProps, 'snapshot'> & {
  readonly planId: string;
  readonly planVersionId: string;
}): ReactNode => (
  <FormCard
    title={t('admin.onboarding.addTask')}
    action={addTask}
    back={back}
    submitLabel={t('admin.onboarding.addTask')}
  >
    <input type="hidden" name="planId" value={planId} />
    <input type="hidden" name="planVersionId" value={planVersionId} />
    <BilingualInput name="title" label={t('admin.onboarding.taskTitle')} language={language} />
    <FieldRow>
      <SelectInput
        name="kind"
        label={t('admin.onboarding.taskKind')}
        choices={TASK_KINDS.map((value) => ({ value, label: t(`onboarding.taskKind.${value}`) }))}
        defaultValue="checklist"
        required
      />
      <SelectInput
        name="owner"
        label={t('onboarding.label.owner')}
        choices={TASK_OWNERS.map((value) => ({
          value,
          label: t(`admin.onboarding.owners.${value}`),
        }))}
        defaultValue="employee"
        required
      />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="dueOffsetDays"
        label={t('admin.onboarding.daysFromStart')}
        type="number"
        inputMode="numeric"
        defaultValue="0"
        hint={t('admin.onboarding.daysHint')}
      />
      <SelectInput
        name="required"
        label={t('onboarding.label.required')}
        choices={[
          { value: 'yes', label: t('onboarding.label.required') },
          { value: 'no', label: t('onboarding.label.optional') },
        ]}
        defaultValue="yes"
        required
      />
    </FieldRow>
  </FormCard>
);

export const PlanEditor = ({ t, language, back, snapshot }: EditorProps): ReactNode => {
  const { plan, versions, templates } = snapshot;
  const draft = versions.find((version) => version.status === 'draft');
  const published = versions.find((version) => version.status === 'published');
  const shown = draft ?? published;
  const tasks = templates.filter((template) => template.planVersionId === shown?.planVersionId);
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-6">
        <h2 className="text-lg font-medium">
          {t('onboarding.label.tasks')}
          {shown === undefined ? null : ` · ${t(`onboarding.versionStatus.${shown.status}`)}`}
        </h2>
        <TaskList
          t={t}
          language={language}
          back={back}
          templates={tasks}
          editable={draft !== undefined}
        />
        <div className="flex flex-wrap gap-2">
          {draft !== undefined && tasks.length > 0 ? (
            <InlineAction
              action={publishPlanVersion}
              back={back}
              fields={{
                planVersionId: draft.planVersionId,
                expectedVersion: String(draft.version),
              }}
              label={t('admin.onboarding.publish')}
              variant="default"
            />
          ) : null}
          {draft === undefined && plan.status !== 'retired' ? (
            <InlineAction
              action={draftPlanVersion}
              back={back}
              fields={{ planId: plan.planId }}
              label={t('admin.onboarding.changeTasks')}
            />
          ) : null}
        </div>
      </Card>
      {draft === undefined ? null : (
        <AddTaskForm
          t={t}
          language={language}
          back={back}
          planId={plan.planId}
          planVersionId={draft.planVersionId}
        />
      )}
    </div>
  );
};
