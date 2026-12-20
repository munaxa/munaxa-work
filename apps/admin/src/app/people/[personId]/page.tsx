import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import type { PersonProfileView } from '@work/people/contracts';

import { leadingJobOf } from '../../../people/employee-jobs';
import { PersonCard } from '../../../people/person-card';
import { ManagePersonSection, loadManagedJobs } from '../../../people/manage-person';
import { NameSection } from '../../../people/person-name';
import {
  AddressesSection,
  ContactsSection,
  EmergencySection,
} from '../../../people/person-profile';
import { apiOutcome, apiRead } from '../../../shell/api-request';
import { namesAndFaces } from '../../../shell/choices';
import { holds } from '../../../shell/session-profile';
import { PersonPaySection } from '../../../compensation/salary-panels';
import { loadSalaryHistory, type SalaryHistory } from '../../../compensation/salary-history';
import type {
  CompensationComponentView,
  CompensationPlanView,
  PayGradeView,
} from '@work/compensation/contracts';
import { AccessState } from '../../../shell/access-state';
import { FlashBanner } from '../../../shell/form-kit';
import { directionOf } from '../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../shell/page-context';

/**
 * One person (walkthrough 2 Dec, F11): the names on the People register now open this page, where
 * HR keeps the profile up to date — contact details, address, emergency contact and name — and goes
 * to the person's job. Each form shows only to somebody People would accept it from, and People
 * still decides.
 */

interface PageProps {
  readonly params: Promise<{ readonly personId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}

interface Paged<TItem> {
  readonly items: readonly TItem[];
}

/**
 * Each job's salary history (owner test 20 Dec 2026), only for a holder of the salary viewer
 * right; nothing is read for anybody else.
 */
const loadPay = async (
  jobs: readonly { readonly employmentId: string; readonly employmentNumber: string }[],
  reader: Parameters<typeof holds>[0],
  language: 'en' | 'ar',
) => {
  if (!holds(reader, 'compensation.salary.read') || jobs.length === 0) return undefined;
  const [plans, components, grades, { faces }] = await Promise.all([
    apiRead<Paged<CompensationPlanView>>('/compensation/plans'),
    apiRead<Paged<CompensationComponentView>>('/compensation/components'),
    apiRead<Paged<PayGradeView>>('/compensation/grades'),
    namesAndFaces(language),
  ]);
  const items = components?.items ?? [];
  const histories = new Map<string, SalaryHistory | undefined>(
    await Promise.all(
      jobs.map(
        async (job) =>
          [
            job.employmentId,
            await loadSalaryHistory(job.employmentId, items, faces, language),
          ] as const,
      ),
    ),
  );
  return {
    plans: plans?.items ?? [],
    components: items,
    grades: grades?.items ?? [],
    histories,
    jobs: jobs.map((job) => ({ employmentId: job.employmentId, label: job.employmentNumber })),
  };
};

/** The person's roles page, when their leading job has a login. */
const rolesHrefOf = (
  managed: Awaited<ReturnType<typeof loadManagedJobs>>,
  employmentId: string | undefined,
  language: string,
): string | undefined => {
  const login = managed?.find((one) => one.job.employmentId === employmentId)?.login;
  return login?.hasLogin === true
    ? `/access/${encodeURIComponent(login.membershipId)}?lang=${language}`
    : undefined;
};

const PersonPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { personId } = await params;
  const context = await pageContext(`/people/${personId}`, searchParams);
  const { language, t, profile: reader } = context;
  const [answer, managed] = await Promise.all([
    apiOutcome<PersonProfileView>(`/people/${encodeURIComponent(personId)}/profile`),
    loadManagedJobs(personId, reader),
  ]);

  if (answer.kind === 'missing') notFound();
  if (answer.kind !== 'ok') {
    return <AccessState state={answer.kind} language={language} screen={t('admin.nav.people')} />;
  }

  const profile = answer.value;
  const back = `/people/${encodeURIComponent(personId)}?lang=${language}`;
  const props = { t, language, profile, reader, back, adding: context.parameter('add') };
  const job = await leadingJobOf(
    (managed ?? []).map((one) => one.job),
    language,
  );
  const pay = await loadPay(
    (managed ?? []).map((one) => one.job),
    reader,
    language,
  );
  const rolesHref = rolesHrefOf(managed, job?.employmentId, language);

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <FlashBanner flash={context.flash} language={language} />
      {/* Design B (owner pick 16 Dec 2026): the profile card beside the sections, no section bar. */}
      <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <PersonCard {...props} job={job} rolesHref={rolesHref} />
        <div className="flex min-w-0 flex-col gap-6">
          <ManagePersonSection
            t={t}
            language={language}
            personId={personId}
            jobs={managed}
            reader={reader}
          />
          {pay === undefined ? null : (
            <PersonPaySection {...pay} t={t} language={language} reader={reader} back={back} />
          )}
          <ContactsSection {...props} />
          <div className="grid gap-6 xl:grid-cols-2">
            <AddressesSection {...props} />
            <EmergencySection {...props} />
          </div>
          <NameSection {...props} />
        </div>
      </div>
    </div>
  );
};

export default PersonPage;
