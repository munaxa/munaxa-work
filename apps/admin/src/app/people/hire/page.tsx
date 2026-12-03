import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { CompensationComponentView, CompensationPlanView } from '@work/compensation/contracts';
import type { EmploymentView } from '@work/employment/contracts';
import type { PersonProfileView, PersonView } from '@work/people/contracts';

import { loadEmploymentLogin, LOGIN_PERMISSION } from '../../../access/sign-ins';
import { JobFields } from '../../../employment/job-fields';
import { nameIn } from '../../../employment/locale';
import { hireJob, hirePerson } from '../../../hire/actions';
import { FinishForm, type FinishFacts } from '../../../hire/finish-form';
import { HireSteps, HireSummary } from '../../../hire/steps';
import { carried, hireStep, isHireStep, type HireStep } from '../../../hire/steps-address';
import { textIn } from '../../../people/locale';
import { ContactFields, IdentityFields, NationalityField } from '../../../people/person-fields';
import { apiRead } from '../../../shell/api-request';
import { employmentChoices, positionChoices, unitChoices } from '../../../shell/choices';
import { CheckboxInput, FormCard, ReadOnlyNote } from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import type { Language, Translate } from '../../../shell/locale';
import { pageContext, type PageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'New employee' };

/**
 * "New employee" (owner decision, 3 Dec 2026): hiring in three steps on one screen, the way most
 * companies hire: the person, then their job, then their salary and login.
 *
 * Recruitment (job requests, candidates, offers) stays a separate module for companies that use it.
 * This screen is the path for everyone else, and it is made of the same API calls as "Add a
 * person", "Give someone a job", "Salary" and "Employee login", so nothing here decides anything the
 * API does not. Which step is shown, and which records it continues, travel in the address; the
 * identifiers are checked to be identifiers and the API still decides whether the reader may see
 * them.
 */
interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const PERSON_MANAGE = 'people.person.manage';
const JOB_MANAGE = 'employment.employment.manage';

const PersonStep = ({
  t,
  language,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}): ReactNode => (
  <FormCard
    title={t('admin.hire.step.person')}
    description={t('admin.hire.personLead')}
    action={hirePerson}
    back={back}
    submitLabel={t('admin.hire.next')}
  >
    <input type="hidden" name="lang" value={language} />
    <IdentityFields t={t} language={language} />
    <NationalityField t={t} language={language} />
    <ContactFields t={t} />
    <CheckboxInput name="acknowledgedDuplicates" label={t('admin.people.acknowledgeDuplicates')} />
  </FormCard>
);

const JobStep = async ({
  t,
  language,
  personId,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly personId: string;
  readonly back: string;
}): Promise<ReactNode> => {
  const [person, units, positions, managers] = await Promise.all([
    apiRead<PersonView>(`/people/${encodeURIComponent(personId)}`),
    unitChoices(language),
    positionChoices(language),
    employmentChoices(language),
  ]);
  const name = person === undefined ? undefined : textIn(person.legalName, language) || undefined;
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
        choices={{ people: [], units, positions, managers }}
        chosen={personId}
        fixedPerson
      />
      <CheckboxInput name="startNow" label={t('admin.hire.startNow')} defaultChecked />
      <p className="text-xs text-muted-foreground">{t('admin.hire.startNowHint')}</p>
    </FormCard>
  );
};

const page = <TItem,>(value: { readonly items?: readonly TItem[] } | undefined): readonly TItem[] =>
  value?.items ?? [];

const workEmailOf = (profile: PersonProfileView | undefined): string | undefined =>
  profile?.contacts?.find(
    (contact) =>
      contact.channel === 'email' && contact.effectiveTo === undefined && contact.isPrimary,
  )?.value ??
  profile?.contacts?.find(
    (contact) => contact.channel === 'email' && contact.effectiveTo === undefined,
  )?.value;

const finishFacts = async (
  context: PageContext,
  personId: string,
  employmentId: string,
): Promise<FinishFacts> => {
  const canPay = holds(context.profile, 'compensation.manage');
  const [snapshot, profile, plans, components, login] = await Promise.all([
    apiRead<{ readonly employment?: EmploymentView }>(
      `/employments/${encodeURIComponent(employmentId)}`,
    ),
    apiRead<PersonProfileView>(`/people/${encodeURIComponent(personId)}/profile`),
    canPay
      ? apiRead<{ readonly items?: readonly CompensationPlanView[] }>('/compensation/plans')
      : undefined,
    canPay
      ? apiRead<{ readonly items?: readonly CompensationComponentView[] }>(
          '/compensation/components',
        )
      : undefined,
    loadEmploymentLogin(employmentId, context.profile),
  ]);
  return {
    personId,
    employmentId,
    startDate: snapshot?.employment?.startDate?.slice(0, 10),
    personName: nameIn(snapshot?.employment?.personName, context.language),
    email: workEmailOf(profile),
    plans: page(plans),
    components: page(components),
    canPay,
    canLogin: holds(context.profile, LOGIN_PERMISSION) && login?.hasLogin !== true,
  };
};

const DoneStep = async ({
  t,
  language,
  personId,
  employmentId,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly personId: string | undefined;
  readonly employmentId: string | undefined;
}): Promise<ReactNode> => {
  const snapshot =
    employmentId === undefined
      ? undefined
      : await apiRead<{ readonly employment?: EmploymentView }>(
          `/employments/${encodeURIComponent(employmentId)}`,
        );
  return (
    <HireSummary
      t={t}
      language={language}
      name={nameIn(snapshot?.employment?.personName, language)}
      employmentNumber={snapshot?.employment?.employmentNumber}
      personId={personId}
      employmentId={employmentId}
    />
  );
};

/** The step the address names, falling back to the first one the carried records allow. */
const stepOf = (
  requested: string | undefined,
  personId: string | undefined,
  employmentId: string | undefined,
): HireStep => {
  const step: HireStep = isHireStep(requested) ? requested : 'person';
  if (step === 'job' && personId === undefined) return 'person';
  if (step === 'finish' && (personId === undefined || employmentId === undefined)) {
    return personId === undefined ? 'person' : 'job';
  }
  return step;
};

const allowed = (context: PageContext, step: HireStep): boolean =>
  step === 'person'
    ? holds(context.profile, PERSON_MANAGE)
    : step === 'job'
      ? holds(context.profile, JOB_MANAGE)
      : true;

const StepBody = async ({
  context,
  step,
  personId,
  employmentId,
}: {
  readonly context: PageContext;
  readonly step: HireStep;
  readonly personId: string | undefined;
  readonly employmentId: string | undefined;
}): Promise<ReactNode> => {
  const { language, t } = context;
  const back = hireStep(language, step, {
    ...(personId === undefined ? {} : { personId }),
    ...(employmentId === undefined ? {} : { employmentId }),
  });
  if (!allowed(context, step)) return <ReadOnlyNote language={language} />;
  if (step === 'person') return <PersonStep t={t} language={language} back={back} />;
  if (step === 'job' && personId !== undefined) {
    return <JobStep t={t} language={language} personId={personId} back={back} />;
  }
  if (step === 'finish' && personId !== undefined && employmentId !== undefined) {
    const facts = await finishFacts(context, personId, employmentId);
    return <FinishForm t={t} language={language} facts={facts} back={back} />;
  }
  return <DoneStep t={t} language={language} personId={personId} employmentId={employmentId} />;
};

const NewEmployeePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/people/hire', searchParams);
  const { language, t } = context;
  const personId = carried(context.parameter('personId'));
  const employmentId = carried(context.parameter('employmentId'));
  const step = stepOf(context.parameter('step'), personId, employmentId);

  return (
    <FormPage
      language={language}
      backHref={`/people?lang=${language}`}
      backLabel={t('admin.people.back')}
      title={t('admin.hire.title')}
      lead={t('admin.hire.lead')}
      flash={context.flash}
    >
      <HireSteps t={t} current={step} />
      <StepBody context={context} step={step} personId={personId} employmentId={employmentId} />
    </FormPage>
  );
};

export default NewEmployeePage;
