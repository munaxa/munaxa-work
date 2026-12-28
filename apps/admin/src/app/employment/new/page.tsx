import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { createEmployment } from '../../../employment/actions';
import { personChoices, positionChoices, unitChoices } from '../../../shell/choices';
import { activeGradeChoices } from '../../../grades/grades-api';
import { JobFields } from '../../../employment/job-fields';
import { FormCard, ReadOnlyNote } from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Give a person a job' };

/**
 * Giving a person a job (C-2): the employment, its start date, and where it sits.
 *
 * The person is chosen from the register by name, never typed as an identifier. Placing the job in
 * a department and position is optional here and done in the same step when chosen, which is what
 * the walkthrough could not do: the HR role could not see departments, and nobody could put Sara in
 * Operations. If the person cannot read departments the list is empty and says so.
 */
interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const NewEmploymentPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/employment/new', searchParams);
  const { language, t, profile } = context;
  const chosen = context.parameter('personId');
  const back =
    chosen === undefined ? context.back : `${context.back}&personId=${encodeURIComponent(chosen)}`;
  const canCreate = holds(profile, 'employment.employment.manage');
  const [people, units, positions, grades] = canCreate
    ? await Promise.all([
        personChoices(language),
        unitChoices(language),
        positionChoices(language),
        activeGradeChoices(language),
      ])
    : [[], [], [], []];

  return (
    <FormPage
      language={language}
      backHref={`/employment?lang=${language}`}
      backLabel={t('admin.employment.back')}
      title={t('admin.employment.add')}
      lead={t('admin.employment.addLead')}
      flash={context.flash}
    >
      {canCreate ? (
        <FormCard
          title={t('admin.employment.job')}
          action={createEmployment}
          back={back}
          submitLabel={t('admin.employment.addSubmit')}
        >
          <input type="hidden" name="lang" value={language} />
          <JobFields t={t} choices={{ people, units, positions, grades }} chosen={chosen} />
        </FormCard>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default NewEmploymentPage;
