import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import type { PersonProfileView } from '@work/people/contracts';

import { PersonPaySection } from '../../../compensation/salary-panels';
import { recordTranslator } from '../../../employment/record-locale';
import { jobLabel, namedJobsOf, type EmployeeJob } from '../../../people/employee-jobs';
import { ManagePersonSection, loadManagedJobs } from '../../../people/manage-person';
import { PersonCard } from '../../../people/person-card';
import { JobTabBody, PayrollProfileLink } from '../../../people/person-job-tabs';
import {
  loadJobTab,
  loadPay,
  loadPayrollFacts,
  rolesHrefOf,
} from '../../../people/person-page-data';
import {
  AddressesSection,
  ContactsSection,
  EmergencySection,
} from '../../../people/person-profile';
import { personHref, personTabOf, personTabs, type PersonTab } from '../../../people/person-tabs';
import { BackgroundBox } from '../../../people/personal-background';
import { ForeignBox, SocialSecurityBox } from '../../../people/personal-documents';
import { FamilyBox, IdentityBox } from '../../../people/personal-identity';
import { AccessState } from '../../../shell/access-state';
import { apiOutcome } from '../../../shell/api-request';
import { FolderTabs } from '../../../shell/folder-tabs';
import { FlashBanner } from '../../../shell/form-kit';
import { formatDate } from '../../../shell/format';
import { directionOf, type Language, type Translate } from '../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import type { SessionProfile } from '../../../shell/session-profile';

/**
 * One employee, on one page (owner 22 Dec 2026: "it should be one profile, add all data and job").
 * The profile card on the side, and folder tabs: Personal (everything a company in Jordan asks for
 * when it hires, each box with its own Change panel), Job (with the position's job description),
 * Attendance, Leave, Pay, Documents and More. The job's old address opens this page on its tab.
 * Only the tab in view is read; each section shows only what its module gives this reader.
 */

interface PageProps {
  readonly params: Promise<{ readonly personId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}

interface Shared {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: PersonProfileView;
  readonly reader: SessionProfile | undefined;
  readonly back: string;
  readonly adding: string | undefined;
  readonly personId: string;
  readonly managed: Awaited<ReturnType<typeof loadManagedJobs>>;
  readonly named: readonly EmployeeJob[];
  readonly labelOf: (employmentId: string) => string;
}

/** Each tab's body is read and built before rendering, so the page renders without waiting. */
const personalTab = async (props: Shared): Promise<ReactNode> => {
  const job = props.named[0];
  const facts = await loadPayrollFacts(job?.employmentId, props.reader);
  const payHref = job === undefined ? undefined : personHref(props.personId, props.language, 'pay');
  return (
    <>
      <IdentityBox {...props} />
      <FamilyBox
        {...props}
        taxFlags={
          facts.payroll === undefined
            ? undefined
            : {
                familyBook: facts.payroll.familyStatusCertificateFiled,
                dependants: facts.payroll.claimsDependantsExemption,
              }
        }
      />
      <ContactsSection {...props} />
      <div className="grid gap-6 xl:grid-cols-2">
        <AddressesSection {...props} />
        <EmergencySection {...props} />
      </div>
      <SocialSecurityBox {...props} payroll={facts.payroll} bank={facts.bank} payHref={payHref} />
      <ForeignBox {...props} />
      <BackgroundBox {...props} />
      {job === undefined ? (
        <ManagePersonSection
          t={props.t}
          language={props.language}
          personId={props.personId}
          jobs={props.managed}
          reader={props.reader}
          labelOf={props.labelOf}
        />
      ) : null}
    </>
  );
};

const payTab = async (props: Shared & { readonly job: EmployeeJob }): Promise<ReactNode> => {
  const pay = await loadPay(props.managed ?? [], props.labelOf, props.reader, props.language);
  return (
    <>
      {pay === undefined ? null : (
        <PersonPaySection
          {...pay}
          t={props.t}
          language={props.language}
          reader={props.reader}
          back={props.back}
        />
      )}
      <PayrollProfileLink
        t={props.t}
        language={props.language}
        employmentId={props.job.employmentId}
        reader={props.reader}
      />
    </>
  );
};

const jobTabs = async (
  props: Shared & { readonly job: EmployeeJob; readonly tab: PersonTab },
): Promise<ReactNode> => {
  const data = await loadJobTab(props.job.employmentId, props.tab, props.reader, props.language);
  if (data === undefined) {
    return (
      <AccessState
        state="forbidden"
        language={props.language}
        screen={props.t('admin.personTabs.job')}
      />
    );
  }
  return (
    <>
      <JobTabBody {...props} {...data} rt={recordTranslator(props.language)} tab={props.tab} />
      {props.tab === 'job' ? (
        <ManagePersonSection
          t={props.t}
          language={props.language}
          personId={props.personId}
          jobs={props.managed}
          reader={props.reader}
          labelOf={props.labelOf}
        />
      ) : null}
    </>
  );
};

const tabBody = (props: Shared & { readonly tab: PersonTab }): Promise<ReactNode> => {
  const job = props.named[0];
  if (job === undefined || props.tab === 'personal') return personalTab(props);
  if (props.tab === 'pay') return payTab({ ...props, job });
  return jobTabs({ ...props, job });
};

/** What every tab is given: the person, their jobs named, and the address to come back to. */
const sharedOf = async (
  context: Awaited<ReturnType<typeof pageContext>>,
  personId: string,
  profile: PersonProfileView,
  managed: Awaited<ReturnType<typeof loadManagedJobs>>,
): Promise<{
  readonly shared: Shared;
  readonly job: EmployeeJob | undefined;
  readonly tab: PersonTab;
}> => {
  const { language, t } = context;
  const named = await namedJobsOf(
    (managed ?? []).map((one) => one.job),
    language,
  );
  const job = named[0];
  const tab = job === undefined ? 'personal' : personTabOf(context.parameter('tab'));
  const labelOf = (employmentId: string): string => {
    const found = named.find((one) => one.employmentId === employmentId);
    return jobLabel(
      found,
      found === undefined
        ? ''
        : t('admin.personJob.startedOn').replace('{date}', formatDate(found.startDate, language)),
    );
  };
  return {
    job,
    tab,
    shared: {
      t,
      language,
      profile,
      reader: context.profile,
      back: personHref(personId, language, tab),
      adding: context.parameter('add'),
      personId,
      managed,
      named,
      labelOf,
    },
  };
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

  const { shared, job, tab } = await sharedOf(context, personId, answer.value, managed);
  const body = await tabBody({ ...shared, tab });

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <FlashBanner flash={context.flash} language={language} />
      <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <PersonCard
          {...shared}
          job={job}
          rolesHref={rolesHrefOf(managed, job?.employmentId, language)}
        />
        <FolderTabs
          label={t('admin.personTabs.label')}
          tabs={personTabs(t, personId, language, job !== undefined)}
          current={tab}
        >
          {body}
        </FolderTabs>
      </div>
    </div>
  );
};

export default PersonPage;
