import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Page, PageHeader, Stack } from '@munaxa/ui';
import type { EmploymentView } from '@work/employment/contracts';

import { directionOf, type Language } from '../../../shell/locale';
import { loadEmployment, loadRecord, type EmployeeRecord } from '../../../employment/record-api';
import { nameIn } from '../../../employment/locale';
import { recordTranslator, short } from '../../../employment/record-locale';
import { EmploymentSummary, employmentTone } from '../../../employment/record-summary';
import {
  ContractsSection,
  IdentitySection,
  PlacementSection,
} from '../../../employment/record-identity';
import {
  AttendanceSection,
  DocumentsSection,
  LeaveSection,
  LearningSection,
} from '../../../employment/record-operations';
import { CustodySection } from '../../../employment/record-assets';
import { loadStandInNotes, StandInNotes } from '../../../employment/record-stand-ins';
import { LettersSection } from '../../../employment/record-letters';
import {
  AssetsSection,
  BoundariesNote,
  CareerSection,
  RelationsSection,
} from '../../../employment/record-governance';
import { Isolated, Status } from '../../../employment/record-frame';
import { ManageEmployment, manageChoices } from '../../../employment/manage';
import { AddLoginCard } from '../../../access/login-sections';
import { loadEmploymentLogin } from '../../../access/sign-ins';
import { RehireLoginCard, loadRehireSource } from '../../../access/rehire-login';
import { StatutoryLink } from '../../../payroll/statutory-form';
import { AccessState } from '../../../shell/access-state';
import { FlashBanner } from '../../../shell/form-kit';
import { accessOf } from '../../../shell/screen-access';
import type { ApiState } from '../../../shell/api-request';
import { pageContext, today } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';
import { formatDate } from '../../../shell/format';
import { PersonAvatar } from '../../../shell/person-avatar';
import { RecordTabs, recordTabOf, type RecordTab } from '../../../employment/record-tabs';

/**
 * One employee, as an HR administrator needs to see them.
 *
 * This is the screen the product did not have. Before it, `people` listed people and `employment`
 * listed employments, eleven other modules held facts about the same human being, and no surface
 * anywhere joined them — so the central object of an HR product had no page.
 *
 * **It is keyed on the employment, not the person.** Every operational module in this product
 * references an employment and none references a person: attendance, leave, letters, custody,
 * disciplinary records and career all hang off the relationship rather than the human. A record
 * keyed on the person would have had to choose one of somebody's employments to show, and choosing
 * is exactly what the architecture refuses to do.
 *
 * **`?asOf=` resolves the whole answer, not a filter.** A placement, a name and a profile are all
 * effective-dated, so "what did this record say last March" is a question this page can answer
 * rather than a query somebody runs by hand.
 *
 * **`?lang=` switches language and direction together.** Direction follows language here exactly as
 * it does in the shell, and never as a separate control.
 *
 * **Presentation only.** It consumes published contracts and holds no business logic: no rule about
 * who may see a date of birth, no idea what makes a custody outstanding, nothing that decides
 * whether a document has expired. Every one of those lives in the module that owns it, and a screen
 * that reimplemented one would be a second, weaker answer to a question the API already decided.
 */

export const metadata: Metadata = { title: 'Employee record' };

interface PageProps {
  readonly params: Promise<{ readonly employmentId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Whether a single module answered anything at all.
 *
 * When none did — the ordinary state of a deployment with no Platform authentication adapter — the
 * record says so once, at the top, instead of repeating the same sentence under twelve headings.
 */
const answeredNothing = (record: EmployeeRecord): boolean =>
  [
    record.profile,
    record.assignments,
    record.reportingLines,
    record.contracts,
    record.documents,
    record.letters,
    record.balances,
    record.attendanceDays,
    record.career,
    record.learning,
    record.violations,
    record.clearance,
  ].every((answer) => answer === undefined);

/**
 * The record's twelve sections, or the one sentence that replaces all of them.
 *
 * When no module answered — the ordinary state of a deployment with no Platform authentication
 * adapter — the record says so once. Twelve headings each carrying the same apology is what that
 * state used to look like, and it read as a broken screen rather than a locked one.
 */
/** The sections behind one tab of the profile (redesign step 4). */
const TabSections = ({
  t,
  language,
  record,
  tab,
}: {
  readonly t: ReturnType<typeof recordTranslator>;
  readonly language: Language;
  readonly record: EmployeeRecord;
  readonly tab: RecordTab;
}): ReactNode => {
  switch (tab) {
    case 'job':
      return (
        <>
          <PlacementSection t={t} language={language} record={record} />
          <ContractsSection t={t} record={record} />
        </>
      );
    case 'leave':
      return <LeaveSection t={t} language={language} record={record} />;
    case 'attendance':
      return <AttendanceSection t={t} record={record} />;
    case 'documents':
      return (
        <>
          <DocumentsSection t={t} language={language} record={record} />
          <LettersSection t={t} language={language} record={record} />
          <CustodySection t={t} language={language} record={record} />
        </>
      );
    case 'growth':
      return (
        <>
          <CareerSection t={t} record={record} />
          <LearningSection t={t} record={record} />
        </>
      );
    case 'company':
      return (
        <>
          <RelationsSection t={t} record={record} />
          <AssetsSection t={t} record={record} />
        </>
      );
    default:
      return (
        <>
          <IdentitySection t={t} language={language} record={record} />
          <PlacementSection t={t} language={language} record={record} />
        </>
      );
  }
};

const RecordBody = ({
  t,
  language,
  record,
  access,
  tab,
}: {
  readonly t: ReturnType<typeof recordTranslator>;
  readonly language: Language;
  readonly record: EmployeeRecord;
  readonly access: ApiState;
  readonly tab: RecordTab;
}): ReactNode =>
  answeredNothing(record) ? (
    // H-3: why nothing answered, from the record's own main read, rather than "not signed in".
    <AccessState state={access} language={language} screen={t('admin.record.title')} />
  ) : (
    <Stack gap={8}>
      <TabSections t={t} language={language} record={record} tab={tab} />
    </Stack>
  );

const RecordHeader = ({
  t,
  language,
  employment,
  photoReference,
}: {
  readonly t: ReturnType<typeof recordTranslator>;
  readonly language: Language;
  readonly employment: EmploymentView;
  readonly photoReference: string | undefined;
}): ReactNode => (
  <PageHeader
    above={
      <a
        href={`/employment?lang=${language}`}
        className="text-xs text-muted-foreground underline underline-offset-4"
      >
        {t('admin.record.backToDirectory')}
      </a>
    }
    title={
      <span className="flex items-center gap-4">
        <PersonAvatar
          personId={employment.personId}
          photoReference={photoReference}
          name={nameIn(employment.personName, language)}
          size="md"
        />
        {/* "Name, employee number" (owner request 3 Dec 2026). */}
        <span>
          {nameIn(employment.personName, language) ?? short(employment.personId)},{' '}
          <Isolated>{employment.employmentNumber}</Isolated>
        </span>
      </span>
    }
    description={
      <>
        {t('admin.label.asOf')}: <Isolated>{formatDate(employment.asOf, language)}</Isolated>
      </>
    }
    actions={
      <Status tone={employmentTone(employment.status)}>
        {t(`employment.status.${employment.status}`)}
      </Status>
    }
  />
);

/** What can be done to the job, its sign-in and its payroll profile: on the Overview tab. */
const OverviewActions = ({
  context,
  language,
  employment,
  choices,
  login,
  rehire,
}: {
  readonly context: Awaited<ReturnType<typeof pageContext>>;
  readonly language: Language;
  readonly employment: EmploymentView;
  readonly choices: Awaited<ReturnType<typeof manageChoices>>;
  readonly login: Awaited<ReturnType<typeof loadEmploymentLogin>>;
  readonly rehire: Awaited<ReturnType<typeof loadRehireSource>>;
}): ReactNode => (
  <>
    <ManageEmployment
      t={context.t}
      employment={employment}
      profile={context.profile}
      back={context.back}
      choices={choices}
    />
    {/* C-1: the employee's own sign-in, from the job it belongs to (munaxa-work#73); a rehired
        person's login from their old job moves here instead (owner pick 10 Dec 2026). */}
    {rehire === undefined ? (
      <AddLoginCard
        t={context.t}
        language={language}
        employment={employment}
        profile={context.profile}
        login={login}
        back={context.back}
      />
    ) : (
      <RehireLoginCard
        t={context.t}
        employmentId={employment.employmentId}
        source={rehire}
        back={context.back}
      />
    )}
    <StatutoryLink
      t={context.t}
      language={language}
      employmentId={employment.employmentId}
      grants={context.profile?.grants}
    />
  </>
);

const EmployeeRecordPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { employmentId } = await params;
  const context = await pageContext(
    `/employment/${encodeURIComponent(employmentId)}`,
    searchParams,
  );
  const { language } = context;
  const asOf = context.parameter('asOf');
  const tab = recordTabOf(context.parameter('tab'));
  const t = recordTranslator(language);

  const employment = await loadEmployment(employmentId, asOf);

  // Asked first and on its own: an identifier the API will not resolve is a 404, not a page of
  // thirteen refusals. `notFound()` renders the route's own `not-found.tsx`.
  if (employment === undefined) notFound();

  const [record, choices, login, standIns] = await Promise.all([
    loadRecord(employment, asOf),
    manageChoices(context.profile, language),
    loadEmploymentLogin(employment.employmentId, context.profile),
    holds(context.profile, 'identity.approval-cover.manage')
      ? loadStandInNotes(employment.employmentId, language, today())
      : Promise.resolve([]),
  ]);
  const rehire =
    tab === 'overview' ? await loadRehireSource(employment, context.profile, login) : undefined;
  const access: ApiState = answeredNothing(record)
    ? await accessOf(`/employments/${encodeURIComponent(employmentId)}/history`)
    : 'ok';
  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <RecordHeader
          t={t}
          language={language}
          employment={employment}
          photoReference={record.profile?.person.photoDocumentId}
        />

        <FlashBanner flash={context.flash} language={language} />
        <StandInNotes t={t} notes={standIns} />

        <EmploymentSummary t={t} language={language} record={record} />

        <RecordTabs
          t={context.t}
          language={language}
          employmentId={employment.employmentId}
          current={tab}
          asOf={asOf}
        />

        {tab !== 'overview' ? null : (
          <OverviewActions
            context={context}
            language={language}
            employment={employment}
            choices={choices}
            login={login}
            rehire={rehire}
          />
        )}

        <RecordBody t={t} language={language} record={record} access={access} tab={tab} />

        <BoundariesNote t={t} />
      </Page>
    </div>
  );
};

export default EmployeeRecordPage;
