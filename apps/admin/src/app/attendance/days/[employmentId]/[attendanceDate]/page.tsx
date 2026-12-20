import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { EmptyState, Page, PageHeader, Stack } from '@munaxa/ui';

import { loadDay, loadDayDetail } from '../../../../../attendance/api';
import {
  attendanceTranslator,
  directionOf,
  isLanguage,
  type Language,
} from '../../../../../attendance/locale';
import { Isolated, Term } from '../../../../../attendance/frame';
import { day as civilDay } from '../../../../../attendance/exact';
import {
  DayFigures,
  DayIdentity,
  DayProvenance,
  ExceptionsSection,
} from '../../../../../attendance/day';
import { CorrectionsSection, EventsSection } from '../../../../../attendance/punches';
import { DAY_TONE } from '../../../../../attendance/tones';
import { viewHref } from '../../../../../attendance/view-frame';
import { PunchFix } from '../../../../../attendance/punch-fix';
import { WaitingRequests } from '../../../../../attendance/correction-decision';
import { FlashBanner } from '../../../../../shell/form-kit';
import { actorJobs } from '../../../../../shell/actors';
import {
  completeJobs,
  jobLookup,
  jobPeople,
  positionTitle,
  type JobPerson,
} from '../../../../../shell/choices';
import { readFlash } from '../../../../../shell/form-result';
import { currentProfile, holds } from '../../../../../shell/session-profile';

/**
 * One attendance day, opened.
 *
 * **The subject is a pair.** An attendance day is addressed by `(employmentId, attendanceDate)` —
 * which is exactly what `attendance.read-day` takes and exactly what `AttendanceDaySnapshot`
 * answers — so the route carries both and asks the module the question the module already answers.
 *
 * **One read, not three.** The snapshot is the day, its events including the superseded ones, and
 * its exceptions, together and from one moment. Rebuilding that from `/days`, `/events` and
 * `/exceptions` would be three permission outcomes and three moments assembled into a page claiming
 * to describe one day.
 *
 * **A 404 and a 403 are different answers, and the route acts on the difference.** A day the module
 * does not have renders Next's not-found page; a refused one renders the withheld state here rather
 * than claiming the day does not exist.
 *
 * **`?lang=` switches language and direction together**, as everywhere else.
 */

export const metadata: Metadata = { title: 'Attendance day' };

interface PageProps {
  readonly params: Promise<{
    readonly employmentId: string;
    readonly attendanceDate: string;
  }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const BackToAttendance = ({
  t,
  language,
}: {
  readonly t: (key: string) => string;
  readonly language: Language;
}): ReactNode => (
  <a
    href={`/attendance?lang=${language}`}
    className="text-xs text-muted-foreground underline underline-offset-4"
  >
    {t('attendance.label.backToAttendance')}
  </a>
);

/** The five regions of the day, apart from the route so the route stays a route. */
const DaySections = ({
  t,
  language,
  detail,
  jobs,
  actors,
}: {
  readonly t: ReturnType<typeof attendanceTranslator>;
  readonly language: Language;
  readonly detail: Awaited<ReturnType<typeof loadDayDetail>>;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly actors: ReadonlyMap<string, JobPerson>;
}): ReactNode => (
  <Stack gap={8}>
    <DayFigures t={t} language={language} attendanceDay={detail.snapshot.day} />
    <ExceptionsSection t={t} exceptions={detail.snapshot.exceptions} />
    <EventsSection
      t={t}
      language={language}
      zone={detail.snapshot.day.zone}
      events={detail.snapshot.events}
    />
    <CorrectionsSection
      t={t}
      language={language}
      zone={detail.snapshot.day.zone}
      corrections={detail.corrections}
      jobs={jobs}
      actors={actors}
      allHref={viewHref(
        'corrections',
        language,
        { employmentId: detail.snapshot.day.employmentId },
        1,
      )}
    />
    <DayProvenance
      t={t}
      language={language}
      attendanceDay={detail.snapshot.day}
      approverName={
        detail.snapshot.day.approvedBy === undefined
          ? undefined
          : actors.get(detail.snapshot.day.approvedBy)?.name
      }
    />
  </Stack>
);

/** A day the reader may not open: said so, rather than claiming it does not exist. */
const WithheldDay = ({
  t,
  language,
}: {
  readonly t: ReturnType<typeof attendanceTranslator>;
  readonly language: Language;
}): ReactNode => (
  <div dir={directionOf(language)} lang={language}>
    <Page width="wide">
      <PageHeader
        above={<BackToAttendance t={t} language={language} />}
        title={t('attendance.label.day')}
      />
      <EmptyState
        title={t('admin.notice.sectionWithheld')}
        description={t('attendance.notice.unauthenticated')}
      />
    </Page>
  </div>
);

/** HR's "Fix a punch" form for this day (owner, 9 Dec 2026). */
const FixPunch = ({
  t,
  detail,
  back,
}: {
  readonly t: ReturnType<typeof attendanceTranslator>;
  readonly detail: Awaited<ReturnType<typeof loadDayDetail>>;
  readonly back: string;
}): ReactNode => (
  <PunchFix
    t={t}
    employmentId={detail.snapshot.day.employmentId}
    attendanceDate={detail.snapshot.day.attendanceDate}
    zone={detail.snapshot.day.zone}
    events={detail.snapshot.events}
    back={back}
  />
);

/**
 * People by name, not identifier (owner test, 13 Dec 2026): the job on each correction, and who
 * asked and who decided.
 */
const correctionPeople = async (
  detail: Awaited<ReturnType<typeof loadDayDetail>>,
  language: Language,
): Promise<{
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly actors: ReadonlyMap<string, JobPerson>;
}> => {
  const corrections = detail.corrections?.items ?? [];
  const jobs = await completeJobs(
    jobLookup(await jobPeople(language)),
    corrections.map((item) => item.employmentId),
    language,
  );
  const actors = await actorJobs(
    [
      ...corrections.flatMap((item) => [item.requestedBy, item.decidedBy]),
      detail.snapshot.day.approvedBy,
    ],
    jobs,
    language,
  );
  return { jobs, actors };
};

const dayWithPeople = async (
  found: Parameters<typeof loadDayDetail>[0],
  language: Language,
): Promise<
  { readonly detail: Awaited<ReturnType<typeof loadDayDetail>> } & Awaited<
    ReturnType<typeof correctionPeople>
  >
> => {
  const detail = await loadDayDetail(found);
  return { detail, ...(await correctionPeople(detail, language)) };
};

const DayHeader = ({
  t,
  language,
  attendanceDay,
}: {
  readonly t: ReturnType<typeof attendanceTranslator>;
  readonly language: Language;
  readonly attendanceDay: { readonly attendanceDate: string; readonly state: string };
}): ReactNode => (
  <PageHeader
    above={<BackToAttendance t={t} language={language} />}
    title={
      <>
        {t('attendance.label.day')} <Isolated>{civilDay(attendanceDay.attendanceDate)}</Isolated>
      </>
    }
    description={t('attendance.label.dayLead')}
    actions={
      <Term t={t} group="day" value={attendanceDay.state} tone={DAY_TONE[attendanceDay.state]} />
    }
  />
);

const AttendanceDayPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { employmentId, attendanceDate } = await params;
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = attendanceTranslator(language);
  const answer = await loadDay(employmentId, attendanceDate);
  if (answer.kind === 'missing') notFound();
  if (answer.kind === 'refused') return <WithheldDay t={t} language={language} />;
  const [{ detail, jobs, actors }, profile, flash] = await Promise.all([
    dayWithPeople(answer.value, language),
    currentProfile(),
    readFlash(single(parameters['r'])),
  ]);
  const position = await positionTitle(detail.employment?.assignment?.positionId, language);
  const attendanceDay = detail.snapshot.day;
  const back = `/attendance/days/${employmentId}/${attendanceDate}?lang=${language}`;
  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <DayHeader t={t} language={language} attendanceDay={attendanceDay} />

        <DayIdentity
          t={t}
          language={language}
          attendanceDay={attendanceDay}
          employment={detail.employment}
          positionTitle={position}
        />

        <FlashBanner flash={flash} language={language} />

        <WaitingRequests
          corrections={detail.corrections?.items ?? []}
          language={language}
          back={back}
          canDecide={holds(profile, 'attendance.correct.approve')}
          zone={detail.snapshot.day.zone}
        />

        {holds(profile, 'attendance.correct.direct') ? (
          <FixPunch t={t} detail={detail} back={back} />
        ) : null}

        <DaySections t={t} language={language} detail={detail} jobs={jobs} actors={actors} />
      </Page>
    </div>
  );
};

export default AttendanceDayPage;
