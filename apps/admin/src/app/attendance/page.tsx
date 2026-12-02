import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader, Stack } from '@munaxa/ui';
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
import { recalculateAttendance } from '../../attendance/actions';
import {
  FixThese,
  RecalculationNotice,
  ViewTabs,
  viewOf,
  type View,
} from '../../attendance/workspace';
import { InlineAction, FlashBanner } from '../../shell/form-kit';
import { FLASH_PARAMETER, readFlash } from '../../shell/form-result';
import { currentProfile, holds } from '../../shell/session-profile';
import type { AttendanceRegister } from '../../attendance/api';
import type { Translate } from '../../shell/locale';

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

/** The sections behind one view. */
const ViewBody = ({
  t,
  language,
  view,
  register,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly view: View;
  readonly register: AttendanceRegister;
}): ReactNode => {
  switch (view) {
    case 'days':
      return (
        <Stack gap={8}>
          <DaysSection t={t} language={language} days={register.days} />
          <ReconciliationSection
            t={t}
            language={language}
            reconciliation={register.reconciliation}
          />
        </Stack>
      );
    case 'corrections':
      return <CorrectionsSection t={t} language={language} corrections={register.corrections} />;
    case 'setup':
      return (
        <Stack gap={8}>
          <a
            href={`/attendance/work-sites?lang=${language}`}
            className="flex flex-col gap-1 rounded-2xl border bg-card px-5 py-4 hover:bg-muted"
          >
            <span className="text-sm font-semibold text-foreground">
              {t('admin.workSites.title')}
            </span>
            <span className="text-sm text-muted-foreground">{t('admin.workSites.linkLead')}</span>
          </a>
          <RosterSection
            t={t}
            language={language}
            roster={register.roster}
            shifts={register.shifts}
          />
          <ShiftsSection t={t} language={language} shifts={register.shifts} />
          <SchedulesSection t={t} language={language} schedules={register.schedules} />
          <ImportsSection t={t} language={language} imports={register.imports} />
        </Stack>
      );
    default:
      return <ExceptionsSection t={t} language={language} exceptions={register.exceptions} />;
  }
};

export const metadata: Metadata = { title: 'Attendance' };

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const AttendancePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = attendanceTranslator(language);
  const view = viewOf(single(parameters['view']));
  const back = `/attendance?view=${view}&lang=${language}`;
  const [register, profile, flash] = await Promise.all([
    loadAttendanceRegister(todayIn(new Date())),
    currentProfile(),
    readFlash(single(parameters[FLASH_PARAMETER])),
  ]);
  // H-3: when nothing answered, say why — signed out, not permitted, or unavailable — rather than
  // always "not signed in".
  const access = registerAnsweredNothing(register) ? await accessOf('/attendance/shifts') : 'ok';
  const screen = adminTranslator(language)('admin.nav.attendance');
  const recalculate = holds(profile, 'attendance.recalculate') ? (
    <InlineAction
      action={recalculateAttendance}
      back={back}
      fields={{}}
      label={t('admin.attendanceView.recalculate')}
      variant="default"
    />
  ) : null;

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          title={t('attendance.label.attendance')}
          description={t('attendance.label.attendanceLead')}
        />
        <FlashBanner flash={flash} language={language} />

        {registerAnsweredNothing(register) ? (
          <AccessState state={access} language={language} screen={screen} />
        ) : (
          <>
            <AttendanceOverview t={t} dashboard={register.dashboard} />
            <RecalculationNotice
              t={t}
              awaiting={register.dashboard?.awaitingRecalculation}
              action={recalculate}
            />
            <ViewTabs t={t} language={language} current={view} />
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="min-w-0">
                <ViewBody t={t} language={language} view={view} register={register} />
              </div>
              <FixThese t={t} language={language} exceptions={register.exceptions} />
            </div>
          </>
        )}

        <RegisterBoundaries t={t} />
      </Page>
    </div>
  );
};

export default AttendancePage;
