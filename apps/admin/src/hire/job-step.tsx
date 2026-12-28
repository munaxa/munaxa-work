import type { ReactNode } from 'react';
import type { PersonView } from '@work/people/contracts';

import { JobFields, type JobValueName, type JobValues } from '../employment/job-fields';
import { activeGradeChoices } from '../grades/grades-api';
import { textIn } from '../people/locale';
import { apiRead } from '../shell/api-request';
import { employmentChoices, positionChoices, unitChoices } from '../shell/choices';
import { CheckboxInput, FormCard } from '../shell/form-kit';
import type { PageContext } from '../shell/page-context';
import { holds } from '../shell/session-profile';

import { hireJob } from './actions';
import { NewPosition } from './new-position';
import { carried, KEPT_JOB_FIELDS, keptValue } from './steps-address';

const IDENTIFIERS: ReadonlySet<string> = new Set(['unitId', 'managerEmploymentId', 'positionId']);

/** What the job form held before "New position", read back from the address and checked. */
const keptValues = (context: PageContext): JobValues => {
  const values: Partial<Record<JobValueName, string>> = {};
  for (const name of [...KEPT_JOB_FIELDS, 'positionId'] as const) {
    if (name === 'startNow') continue;
    const raw = context.parameter(name);
    const value = IDENTIFIERS.has(name) ? carried(raw) : keptValue(raw);
    if (value !== undefined) values[name] = value;
  }
  return values;
};

/** "They have started work": ticked at first, and as the person left it after adding a position. */
const startNowChecked = (context: PageContext): boolean =>
  context.parameter('kept') !== '1' || context.parameter('startNow') === 'on';

/** Step 2: the job, its place in the company and its manager, with "New position" beside it. */
export const JobStep = async ({
  context,
  personId,
  back,
}: {
  readonly context: PageContext;
  readonly personId: string;
  readonly back: string;
}): Promise<ReactNode> => {
  const { language, t } = context;
  const [person, units, positions, managers, grades] = await Promise.all([
    apiRead<PersonView>(`/people/${encodeURIComponent(personId)}`),
    unitChoices(language),
    positionChoices(language),
    employmentChoices(language),
    activeGradeChoices(language),
  ]);
  const name = person === undefined ? undefined : textIn(person.legalName, language) || undefined;
  const canAddPosition = holds(context.profile, 'organization.position.manage');
  return (
    <FormCard
      title={t('admin.hire.step.job')}
      description={
        name === undefined ? t('admin.hire.jobLead') : `${name}: ${t('admin.hire.jobLead')}`
      }
      action={hireJob}
      back={back}
      submitLabel={t('admin.hire.next')}
    >
      <input type="hidden" name="lang" value={language} />
      <JobFields
        t={t}
        choices={{ people: [], units, positions, managers, grades }}
        chosen={personId}
        fixedPerson
        values={keptValues(context)}
        positionSlot={canAddPosition ? <NewPosition t={t} language={language} /> : null}
      />
      <CheckboxInput
        name="startNow"
        label={t('admin.hire.startNow')}
        defaultChecked={startNowChecked(context)}
      />
      <p className="text-xs text-muted-foreground">{t('admin.hire.startNowHint')}</p>
    </FormCard>
  );
};
