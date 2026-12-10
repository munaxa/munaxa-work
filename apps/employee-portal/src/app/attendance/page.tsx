import type { ReactNode } from 'react';

import { MonthPicker } from '../../attendance/month-picker';
import { MonthlySummary, MyDays, TodayTimeline } from '../../attendance/my-days';
import { duration, monthOf } from '../../attendance/time';
import { monthFigures } from '../../attendance/today';
import type { OwnAttendance } from '../../attendance/views';
import { apiGet } from '../../shell/api';
import { Icon } from '../../shell/icons';
import { mePage, single, type MeContext } from '../../shell/me-page';
import { Empty, PageBanner, Panel, Tile } from '../../shell/page-parts';
import { tabHref } from '../../shell/portal-tabs';

/**
 * The month asked for: `y` and `m` from the month and year lists, or the older `month=YYYY-MM`
 * link. Anything else is dropped and the current month is shown (`monthOf` checks the shape).
 */
const chosenMonth = (parameters: MeContext['parameters']): string | undefined => {
  const year = single(parameters['y']);
  const month = single(parameters['m']);

  if (year !== undefined && month !== undefined) return `${year}-${month}`;
  return single(parameters['month']);
};

/** Why there is nothing to show: clock-ins are not part of the plan, or the read failed. */
const NotOffered = ({
  forbidden,
  t,
}: {
  readonly forbidden: boolean;
  readonly t: MeContext['t'];
}): ReactNode => (
  <Panel title={t('attendance.heading')}>
    <Empty>{forbidden ? t('attendance.notOffered') : t('portal.state.unavailable')}</Empty>
  </Panel>
);

/** The month in four numbers, and the way to the reader's missed punches. */
const MonthTiles = ({
  figures,
  monthName,
  missed,
  t,
  language,
}: {
  readonly figures: ReturnType<typeof monthFigures>;
  readonly monthName: string;
  readonly missed: number;
  readonly t: MeContext['t'];
  readonly language: MeContext['language'];
}): ReactNode => (
  <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
    <Tile
      icon="calendar"
      tone="rose"
      label={t('ui.attendance.thisMonth', { month: monthName })}
      value={String(figures.workedDays)}
      hint={t('ui.attendance.workedDays')}
    />
    <Tile
      icon="clock"
      tone="amber"
      label={t('ui.attendance.totalWorked')}
      value={<span dir="ltr">{duration(figures.workedMinutes)}</span>}
    />
    <Tile
      icon="calendarX"
      tone="red"
      label={t('ui.attendance.absentDays')}
      value={String(figures.absentDays)}
    />
    <Tile
      icon="hourglass"
      tone="amber"
      label={t('ui.attendance.shortDays')}
      value={String(figures.shortDays)}
    />
    <a
      href={tabHref('attendance', language, '/requests')}
      className="me-panel col-span-2 flex items-center justify-center gap-2 rounded-2xl border border-border bg-card p-4 font-semibold text-primary xl:col-span-1"
    >
      <Icon name="listChecks" />
      {t('ui.attendance.requestsLink')}
      {missed > 0 ? (
        <span className="rounded-full bg-red-600 px-2 text-xs text-white">{missed}</span>
      ) : null}
    </a>
  </div>
);

/** The month's days, with the month to show and the way back to this month. */
const DaysPanel = ({
  attendance,
  month,
  today,
  t,
  language,
}: {
  readonly attendance: OwnAttendance;
  readonly month: string;
  readonly today: string;
  readonly t: MeContext['t'];
  readonly language: MeContext['language'];
}): ReactNode => (
  <Panel
    icon="calendar"
    title={t('attendance.heading')}
    actions={
      <div className="flex flex-wrap items-center gap-2">
        <MonthPicker shown={month} today={today} t={t} language={language} />
        <a href={tabHref('attendance', language)} className="me-button me-button-outline h-10">
          <Icon name="rotate" size={16} />
          {t('ui.attendance.today')}
        </a>
      </div>
    }
  >
    <MyDays attendance={attendance} t={t} language={language} />
  </Panel>
);

/**
 * The reader's own clock-ins (owner mockup "My Clock-ins", 10 Dec 2026): the month in four
 * numbers, its days, today's punches and days worked out of the working days. Never a location.
 */
const AttendancePage = async ({ t, language, parameters }: MeContext): Promise<ReactNode> => {
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  const span = monthOf(chosenMonth(parameters), today);
  const answer = await apiGet<OwnAttendance>(`/me/attendance?from=${span.from}&to=${span.to}`);
  const banner = (
    <PageBanner icon="timer" title={t('ui.attendance.title')} lead={t('ui.attendance.lead')} />
  );

  if (answer.kind !== 'ok') {
    return (
      <>
        {banner}
        <NotOffered forbidden={answer.kind === 'forbidden'} t={t} />
      </>
    );
  }
  const attendance = answer.value;
  const figures = monthFigures(attendance.days, attendance.today);
  const monthName = new Intl.DateTimeFormat(`${language}-u-nu-latn`, {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${span.month}-01T12:00:00Z`));
  const missed = attendance.missedPunches?.length ?? 0;

  return (
    <>
      {banner}
      <MonthTiles
        figures={figures}
        monthName={monthName}
        missed={missed}
        t={t}
        language={language}
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <DaysPanel
          attendance={attendance}
          month={span.month}
          today={today}
          t={t}
          language={language}
        />
        <div className="flex flex-col gap-4">
          <TodayTimeline attendance={attendance} nowMs={Date.now()} t={t} language={language} />
          <MonthlySummary
            worked={figures.workedDays}
            working={figures.workingDays}
            monthName={monthName}
            t={t}
          />
        </div>
      </div>
    </>
  );
};

export default mePage('attendance', AttendancePage);
