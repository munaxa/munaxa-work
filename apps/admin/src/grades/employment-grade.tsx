import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { EmploymentView } from '@work/employment/contracts';

import { SelectInput, type Choice } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { Panel, StatusPill } from '../shell/page-parts';
import { holds, type SessionProfile } from '../shell/session-profile';
import { PanelCancel, SidePanel } from '../shell/side-panel';

import { setEmploymentGrade } from './grade-actions';
import { gradeChoices, gradeNameOf, type GradeView } from './grades-api';

/** "Change grade": a side panel with the grades on offer, the empty option taking it off. */
const ChangeGrade = ({
  t,
  employment,
  back,
  choices,
  named,
}: {
  readonly t: Translate;
  readonly employment: EmploymentView;
  readonly back: string;
  readonly choices: readonly Choice[];
  readonly named: boolean;
}): ReactNode => (
  <SidePanel
    label={named ? t('admin.grades.change') : t('admin.grades.set')}
    title={t('admin.grades.change')}
    closeLabel={t('admin.confirmDelete.cancel')}
  >
    <form action={setEmploymentGrade} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="employmentId" value={employment.employmentId} />
      <input type="hidden" name="expectedVersion" value={String(employment.version)} />
      <p className="text-sm text-muted-foreground">{t('admin.grades.changeLead')}</p>
      <SelectInput
        name="employmentClassCode"
        label={t('admin.grades.grade')}
        choices={choices}
        placeholder={t('admin.grades.noGrade')}
        hint={t('admin.grades.labelOnly')}
        {...(employment.employmentClassCode === undefined
          ? {}
          : { defaultValue: employment.employmentClassCode })}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <PanelCancel label={t('admin.confirmDelete.cancel')} />
        <Button type="submit" size="sm">
          {t('admin.grades.save')}
        </Button>
      </div>
    </form>
  </SidePanel>
);

/**
 * The job's staff grade on the employee's page (owner, 28 Dec 2026), with "Change grade" for
 * whoever may manage jobs. Choosing the empty option takes the grade off. A grade that was retired
 * stays offered to the person who already has it, so saving their page never loses it.
 */
export const EmploymentGrade = ({
  t,
  language,
  employment,
  grades,
  profile,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly employment: EmploymentView;
  readonly grades: readonly GradeView[];
  readonly profile: SessionProfile | undefined;
  readonly back: string;
}): ReactNode => {
  const current = employment.employmentClassCode;
  const name = gradeNameOf(grades, current, language);
  const canChange =
    holds(profile, 'employment.employment.manage') &&
    employment.status !== 'ended' &&
    grades.some((grade) => grade.active || grade.code === current);

  return (
    <Panel
      icon="tag"
      title={t('admin.grades.grade')}
      actions={
        canChange ? (
          <ChangeGrade
            t={t}
            employment={employment}
            back={back}
            choices={gradeChoices(grades, language, current)}
            named={name !== undefined}
          />
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {name === undefined ? (
          <span className="text-muted-foreground">{t('admin.grades.noGrade')}</span>
        ) : (
          <StatusPill tone="muted">
            <bdi>{name}</bdi>
          </StatusPill>
        )}
        {grades.length === 0 && holds(profile, 'employment.employment.manage') ? (
          <a
            className="text-primary underline underline-offset-4"
            href={`/grades?lang=${language}`}
          >
            {t('admin.grades.manageLink')}
          </a>
        ) : null}
      </div>
    </Panel>
  );
};
