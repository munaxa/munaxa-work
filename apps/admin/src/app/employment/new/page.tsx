import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { createEmployment } from '../../../employment/actions';
import { personChoices, positionChoices, unitChoices } from '../../../shell/choices';
import {
  FieldRow,
  FormCard,
  ReadOnlyNote,
  SelectInput,
  TextInput,
  type Choice,
} from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import type { Translate } from '../../../shell/locale';
import { pageContext, today, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Give a person a job' };

/** Employment type codes a Jordanian company commonly uses. Codes the company owns; labels ours. */
const EMPLOYMENT_TYPES = ['full-time', 'part-time', 'fixed-term', 'temporary', 'intern'];

/** Contract kinds Jordanian labour law distinguishes; each is an ordinary tenant code. */
const CONTRACT_TYPES = ['indefinite', 'fixed-term'] as const;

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

interface JobChoices {
  readonly people: readonly Choice[];
  readonly units: readonly Choice[];
  readonly positions: readonly Choice[];
}

const ContractFields = ({ t }: { readonly t: Translate }): ReactNode => (
  <>
    <FieldRow>
      <SelectInput
        name="contractTypeCode"
        label={t('admin.employment.contractType')}
        choices={CONTRACT_TYPES.map((value) => ({
          value,
          label: t(`admin.employment.contractTypes.${value}`),
        }))}
        required
        defaultValue="indefinite"
      />
      <TextInput
        name="workingHoursPerWeek"
        type="number"
        label={t('admin.employment.weeklyHours')}
        hint={t('admin.employment.weeklyHoursHint')}
        required
        defaultValue="40"
      />
    </FieldRow>
    <TextInput
      name="externalEmployeeNumber"
      label={t('admin.employment.externalNumber')}
      hint={t('admin.employment.externalNumberHint')}
    />
  </>
);

const JobFields = ({
  t,
  choices,
  chosen,
}: {
  readonly t: Translate;
  readonly choices: JobChoices;
  readonly chosen: string | undefined;
}): ReactNode => (
  <>
    <SelectInput
      name="personId"
      label={t('admin.employment.person')}
      choices={choices.people}
      required
      placeholder={t('admin.form.choose')}
      {...(chosen === undefined ? {} : { defaultValue: chosen })}
      hint={choices.people.length === 0 ? t('admin.employment.noPeople') : undefined}
    />
    <FieldRow>
      <SelectInput
        name="employmentTypeCode"
        label={t('admin.employment.type')}
        choices={EMPLOYMENT_TYPES.map((value) => ({
          value,
          label: t(`admin.employment.types.${value}`),
        }))}
        required
        defaultValue="full-time"
      />
      <TextInput
        name="startDate"
        type="date"
        label={t('admin.employment.startDate')}
        required
        defaultValue={today()}
      />
    </FieldRow>
    <ContractFields t={t} />
    <FieldRow>
      <SelectInput
        name="unitId"
        label={t('admin.employment.unit')}
        choices={choices.units}
        placeholder={t('admin.form.optional')}
        hint={choices.units.length === 0 ? t('admin.employment.noUnits') : undefined}
      />
      <SelectInput
        name="positionId"
        label={t('admin.employment.position')}
        choices={choices.positions}
        placeholder={t('admin.form.optional')}
      />
    </FieldRow>
  </>
);

const NewEmploymentPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/employment/new', searchParams);
  const { language, t, profile } = context;
  const chosen = context.parameter('personId');
  const back =
    chosen === undefined ? context.back : `${context.back}&personId=${encodeURIComponent(chosen)}`;
  const canCreate = holds(profile, 'employment.employment.manage');
  const [people, units, positions] = canCreate
    ? await Promise.all([personChoices(language), unitChoices(language), positionChoices(language)])
    : [[], [], []];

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
          <JobFields t={t} choices={{ people, units, positions }} chosen={chosen} />
        </FormCard>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default NewEmploymentPage;
