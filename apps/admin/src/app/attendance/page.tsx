import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { recalculateAttendance } from '../../attendance/actions';
import { loadAttendanceRegister, registerAnsweredNothing } from '../../attendance/api';
import { todayIn } from '../../attendance/exact';
import {
  attendanceTranslator,
  directionOf,
  isLanguage,
  type Language,
} from '../../attendance/locale';
import { chosenDate, DayStepper } from '../../attendance/overview';
import { RegisterBoundaries } from '../../attendance/register';
import { AttendanceBody, loadView } from '../../attendance/view-body';
import { viewOf, type View } from '../../attendance/workspace';
import { AccessState } from '../../shell/access-state';
import { jobLookup, jobPeople } from '../../shell/choices';
import { FlashBanner, InlineAction } from '../../shell/form-kit';
import { FLASH_PARAMETER, readFlash } from '../../shell/form-result';
import { translator as adminTranslator, type Translate } from '../../shell/locale';
import { PageHeading } from '../../shell/page-parts';
import { accessOf } from '../../shell/screen-access';
import { currentProfile, holds, type SessionProfile } from '../../shell/session-profile';
import { UiIcon } from '../../shell/ui-icons';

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
 * **Redesigned 2026-11-30, then from the owner's mockups 10 Dec 2026.** The views (`?view=`) share
 * one header, one row of tabs, the same tiles, filter row, tables and page numbers
 * (`attendance/view-body.tsx`), and a banner says when days await recalculation. Recalculating is the one write offered here, as the signed-in person and only to
 * a role holding `attendance.recalculate`; it posts a form, so no loading boundary may wrap this
 * page (see `shell/loading-boundaries.test.ts`).
 */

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
    {view === 'overview' && holds(profile, 'attendance.export') ? (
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
  const [register, profile, flash, people] = await Promise.all([
    loadAttendanceRegister(date),
    currentProfile(),
    readFlash(single(parameters[FLASH_PARAMETER])),
    jobPeople(language),
  ]);
  const jobs = jobLookup(people);
  const parameter = (name: string): string | undefined => single(parameters[name]);
  const data = await loadView(view, { date, today, parameter, jobs, language, profile });
  const nothing = registerAnsweredNothing(register);
  // H-3: when nothing answered, say why — signed out, not permitted, or unavailable — rather than
  // always "not signed in".
  const access = nothing ? await accessOf('/attendance/shifts') : 'ok';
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
        lead={t(`admin.attendanceList.lead.${view}`)}
        {...(nothing ? {} : { actions: <HeaderActions {...actions} /> })}
      />
      <FlashBanner flash={flash} language={language} />
      {nothing ? (
        <AccessState
          state={access}
          language={language}
          screen={adminTranslator(language)('admin.nav.attendance')}
        />
      ) : (
        <AttendanceBody
          {...{ t, language, data, register, jobs, date, today }}
          profile={profile}
          workSites={holds(profile, 'attendance.policy.manage')}
          rights={{
            manage: holds(profile, 'attendance.schedule.manage'),
            roster: holds(profile, 'attendance.roster.manage'),
            import: holds(profile, 'attendance.import'),
          }}
        />
      )}
      {view === 'setup' ? <RegisterBoundaries t={t} /> : null}
    </div>
  );
};

export default AttendancePage;
