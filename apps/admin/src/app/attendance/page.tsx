import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Stack } from '@munaxa/ui';
import { AccessState } from '../../shell/access-state';
import { translator as adminTranslator } from '../../shell/locale';
import { accessOf } from '../../shell/screen-access';

import { loadAttendanceRegister, registerAnsweredNothing } from '../../attendance/api';
import {
  attendanceTranslator,
  directionOf,
  isLanguage,
  type Language,
} from '../../attendance/locale';
import { todayIn } from '../../attendance/exact';
import {
  AttendanceOverview,
  DaysSection,
  ExceptionsSection,
  ReconciliationSection,
  RegisterBoundaries,
} from '../../attendance/register';
import {
  ImportsSection,
  RosterSection,
  SchedulesSection,
  ShiftsSection,
} from '../../attendance/configuration';
import { CorrectionsSection } from '../../attendance/punches';
import { chosenDate, DayStepper } from '../../attendance/overview';
import {
  loadOverviewExtras,
  OverviewView,
  type OverviewExtras,
} from '../../attendance/overview-view';
import { PageHeading } from '../../shell/page-parts';
import { UiIcon } from '../../shell/ui-icons';
import { recalculateAttendance } from '../../attendance/actions';
import {
  ExceptionControls,
  exceptionApiQuery,
  exceptionListOf,
} from '../../attendance/exception-controls';
import type { ListQuery } from '../../shell/list-controls';
import {
  FixThese,
  RecalculationNotice,
  ViewTabs,
  viewOf,
  type View,
} from '../../attendance/workspace';
import { InlineAction, FlashBanner } from '../../shell/form-kit';
import { FLASH_PARAMETER, readFlash } from '../../shell/form-result';
import { currentProfile, holds, type SessionProfile } from '../../shell/session-profile';
import type { AttendanceRegister } from '../../attendance/api';
import type { Translate } from '../../shell/locale';
import { jobLookup, jobPeople, type JobPerson } from '../../shell/choices';

/**
 * Attendance, as work rather than as ten cards.
 *
 * The screen this replaced stacked ten `Card`s down one column in the order the reads happened to
 * be issued, opened nothing at all, showed six rows of nine thousand with nothing saying so,
 * rendered every employment as the same eight truncated characters, and printed five raw catalogue
 * keys to customers in both languages.
 *
 * The order here is an attendance administrator's own: today's six counts, then **the exception
 * queue**, because that is the work rather than the register behind it, then the days, then what is
 * quietly not being recalculated, and only then the rota and the definitions people are measured
 * against.
 *
 * **Every figure is the server's.** The overview is the dashboard's own counts, every duration is
 * the minutes the module published, and the totals beside each section are `PagedResult.total`.
 * Nothing here decides who was late — the module raised an exception carrying its own minutes, its
 * own severity and its own sentence.
 *
 * **`?lang=ar`** switches language *and* direction together.
 *
 * **Redesigned 2026-11-30 (owner-approved, step 3 of 6).** The sections sit behind four views
 * (`?view=`), the open exceptions stay beside them, and a banner says when days await
 * recalculation. Recalculating is the one write offered here, as the signed-in person and only to
 * a role holding `attendance.recalculate`; it posts a form, so no loading boundary may wrap this
 * page (see `shell/loading-boundaries.test.ts`).
 */

/** The set-up view: clock-in areas, the rota and the definitions people are measured against. */
const SetupView = ({
  t,
  language,
  register,
  jobs,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
}): ReactNode => (
  <Stack gap={8}>
    <a
      href={`/attendance/work-sites?lang=${language}`}
      className="flex flex-col gap-1 rounded-2xl border bg-card px-5 py-4 hover:bg-muted"
    >
      <span className="text-sm font-semibold text-foreground">{t('admin.workSites.title')}</span>
      <span className="text-sm text-muted-foreground">{t('admin.workSites.linkLead')}</span>
    </a>
    <RosterSection
      t={t}
      language={language}
      jobs={jobs}
      roster={register.roster}
      shifts={register.shifts}
    />
    <ShiftsSection t={t} language={language} shifts={register.shifts} />
    <SchedulesSection t={t} language={language} schedules={register.schedules} />
    <ImportsSection t={t} language={language} imports={register.imports} />
  </Stack>
);

/** The sections behind one view. */
const ViewBody = ({
  t,
  language,
  view,
  register,
  jobs,
  controls,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly view: View;
  readonly register: AttendanceRegister;
  readonly controls?: ReactNode;
}): ReactNode => {
  switch (view) {
    case 'overview':
      return null;
    case 'days':
      return (
        <Stack gap={8}>
          <DaysSection t={t} language={language} jobs={jobs} days={register.days} />
          <ReconciliationSection
            t={t}
            language={language}
            jobs={jobs}
            reconciliation={register.reconciliation}
          />
        </Stack>
      );
    case 'corrections':
      return (
        <CorrectionsSection
          t={t}
          language={language}
          jobs={jobs}
          corrections={register.corrections}
        />
      );
    case 'setup':
      return <SetupView t={t} language={language} register={register} jobs={jobs} />;
    default:
      return (
        <ExceptionsSection
          t={t}
          language={language}
          jobs={jobs}
          exceptions={register.exceptions}
          controls={controls}
        />
      );
  }
};

export const metadata: Metadata = { title: 'Attendance' };

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const RecalculateButton = ({
  t,
  back,
}: {
  readonly t: Translate;
  readonly back: string;
}): ReactNode => (
  <InlineAction
    action={recalculateAttendance}
    back={back}
    fields={{}}
    label={t('admin.attendanceView.recalculate')}
    variant="default"
  />
);

/** The day stepper, the Excel download and the recalculation, beside the title. */
const HeaderActions = ({
  t,
  language,
  view,
  date,
  today,
  profile,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly view: View;
  readonly date: string;
  readonly today: string;
  readonly profile: SessionProfile | undefined;
  readonly back: string;
}): ReactNode => (
  <div className="flex flex-wrap items-center gap-2">
    {view === 'overview' ? (
      <DayStepper t={t} language={language} date={date} today={today} />
    ) : null}
    {holds(profile, 'attendance.export') ? (
      <a
        href={`/reports/daily-attendance?from=${date}&to=${date}&lang=${language}`}
        className="inline-flex h-11 items-center gap-2 rounded-xl border border-primary/40 bg-card px-4 text-sm font-semibold text-primary hover:bg-primary/5"
      >
        <UiIcon name="download" size={18} />
        {t('admin.attendanceOverview.downloadExcel')}
      </a>
    ) : null}
    {holds(profile, 'attendance.recalculate') ? <RecalculateButton t={t} back={back} /> : null}
  </div>
);

/** Every other view: today's six counts, the view, and the exceptions to fix beside it. */
const RegisterView = ({
  t,
  language,
  view,
  register,
  jobs,
  listed,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly view: View;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  /** The exceptions list's page, order and filters, on the Exceptions view only. */
  readonly listed: ListQuery | undefined;
}): ReactNode => (
  <>
    <AttendanceOverview t={t} dashboard={register.dashboard} />
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        <ViewBody
          t={t}
          language={language}
          view={view}
          register={register}
          jobs={jobs}
          controls={
            listed === undefined ? undefined : (
              <ExceptionControls
                t={t}
                list={adminTranslator(language)}
                language={language}
                query={listed}
                total={register.exceptions?.total ?? 0}
                jobs={jobs}
              />
            )
          }
        />
      </div>
      <FixThese t={t} language={language} jobs={jobs} exceptions={register.exceptions} />
    </div>
  </>
);

/** The views, the recalculation notice and the open view. */
const AttendanceBody = ({
  t,
  language,
  view,
  register,
  jobs,
  extras,
  date,
  today,
  workSites,
  listed,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly view: View;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly extras: OverviewExtras | undefined;
  readonly date: string;
  readonly today: string;
  readonly workSites: boolean;
  readonly listed: ListQuery | undefined;
}): ReactNode => (
  <>
    <ViewTabs t={t} language={language} current={view} workSites={workSites} />
    <RecalculationNotice t={t} awaiting={register.dashboard?.awaitingRecalculation} action={null} />
    {extras !== undefined ? (
      <OverviewView {...{ t, language, register, jobs, extras, date, today }} />
    ) : (
      <RegisterView {...{ t, language, view, register, jobs, listed }} />
    )}
  </>
);

const AttendancePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = attendanceTranslator(language);
  const view = viewOf(single(parameters['view']));
  const today = todayIn(new Date());
  // The Overview can look back at another day (owner pick 9 Dec 2026); the other views stay on today.
  const date = view === 'overview' ? chosenDate(single(parameters['date']), today) : today;
  const back = `/attendance?view=${view}${date === today ? '' : `&date=${date}`}&lang=${language}`;
  const listed = exceptionListOf(view, parameters);
  const [register, profile, flash, people, extras] = await Promise.all([
    loadAttendanceRegister(date, exceptionApiQuery(listed)),
    currentProfile(),
    readFlash(single(parameters[FLASH_PARAMETER])),
    jobPeople(language),
    view === 'overview'
      ? loadOverviewExtras(date, (name) => single(parameters[name]))
      : Promise.resolve(undefined),
  ]);
  const jobs = jobLookup(people);
  const nothing = registerAnsweredNothing(register);
  // H-3: when nothing answered, say why — signed out, not permitted, or unavailable — rather than
  // always "not signed in".
  const access = nothing ? await accessOf('/attendance/shifts') : 'ok';
  const screen = adminTranslator(language)('admin.nav.attendance');
  const actions = { t, language, view, date, today, profile, back };

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <PageHeading
        icon="calendar"
        title={t('attendance.label.attendance')}
        lead={t('attendance.label.attendanceLead')}
        {...(nothing ? {} : { actions: <HeaderActions {...actions} /> })}
      />
      <FlashBanner flash={flash} language={language} />
      {nothing ? (
        <AccessState state={access} language={language} screen={screen} />
      ) : (
        <AttendanceBody
          {...{ t, language, view, register, jobs, extras, date, today, listed }}
          workSites={holds(profile, 'attendance.policy.manage')}
        />
      )}
      {view === 'overview' ? null : <RegisterBoundaries t={t} />}
    </div>
  );
};

export default AttendancePage;
