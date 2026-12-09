import type { ReactNode } from 'react';
import { Card, KpiGrid, StatCard } from '@munaxa/ui';
import type { AttendanceDashboardView, AttendanceExceptionView } from '@work/attendance/contracts';

import { CardHeading, Ring } from '../home/today';
import { JobName } from '../shell/job-name';
import type { Listing } from './api';
import { DASH, minutes } from './exact';
import { Isolated, Term, Verdict, type AttendanceProps } from './frame';
import type { Language } from './locale';
import { dayHref } from './register';
import { SEVERITY_TONE } from './tones';

/**
 * Attendance's Overview (owner pick 9 Dec 2026, "Build all except department filter"): one day's
 * counts as tiles, the last seven days as bars, the day as a ring, and the open exceptions as a
 * table. Every figure is Attendance's own dashboard, read once per day shown; the only arithmetic
 * here is shares of the expected count and the "not in yet" remainder the home card already uses.
 */

/** A civil date `days` before or after `date` (`YYYY-MM-DD`). */
export const shiftDate = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The seven dates ending at `date`, oldest first. */
export const weekEnding = (date: string): string[] =>
  Array.from({ length: 7 }, (_, index) => shiftDate(date, index - 6));

const isCivilDate = (value: string | undefined): value is string =>
  value !== undefined &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

/** The day the reader asked for, never after today; today when none or a bad one was asked. */
export const chosenDate = (requested: string | undefined, today: string): string =>
  isCivilDate(requested) && requested <= today ? requested : today;

/** A whole percent of `part` in `whole`, or undefined when there is no whole. */
export const percentOf = (part: number, whole: number): number | undefined =>
  whole > 0 ? Math.round((part / whole) * 100) : undefined;

const formatter = (language: Language, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB', {
    timeZone: 'UTC',
    ...options,
  });

const at = (date: string): Date => new Date(`${date}T00:00:00Z`);

export const longDay = (date: string, language: Language): string =>
  formatter(language, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(
    at(date),
  );

const weekday = (date: string, language: Language): string =>
  formatter(language, { weekday: 'short' }).format(at(date));

const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  Object.entries(values).reduce(
    (out, [key, value]) => out.replaceAll(`{${key}}`, String(value)),
    text,
  );

/** The previous and next day around the chosen one; no "next" past today. */
export const DayStepper = ({
  t,
  language,
  date,
  today,
}: AttendanceProps & {
  readonly language: Language;
  readonly date: string;
  readonly today: string;
}): ReactNode => {
  const href = (to: string) => `/attendance?view=overview&date=${to}&lang=${language}`;
  const arrow = 'inline-flex size-10 items-center justify-center rounded-xl text-lg';
  return (
    <nav
      aria-label={t('admin.attendanceOverview.chooseDay')}
      className="inline-flex items-center rounded-2xl border border-border bg-card"
    >
      <a
        href={href(shiftDate(date, -1))}
        className={`${arrow} text-muted-foreground hover:bg-muted hover:text-foreground`}
        aria-label={t('admin.attendanceOverview.previousDay')}
      >
        <span aria-hidden="true" className="rtl:-scale-x-100">
          ‹
        </span>
      </a>
      <span className="px-2 text-sm font-semibold">
        <Isolated>{longDay(date, language)}</Isolated>
      </span>
      {date < today ? (
        <a
          href={href(shiftDate(date, 1))}
          className={`${arrow} text-muted-foreground hover:bg-muted hover:text-foreground`}
          aria-label={t('admin.attendanceOverview.nextDay')}
        >
          <span aria-hidden="true" className="rtl:-scale-x-100">
            ›
          </span>
        </a>
      ) : (
        <span className={`${arrow} text-muted-foreground/40`} aria-hidden="true">
          <span className="rtl:-scale-x-100">›</span>
        </span>
      )}
    </nav>
  );
};

/** The day's counts as tiles, with each share of the people expected. */
export const OverviewTiles = ({
  t,
  dashboard,
}: AttendanceProps & { readonly dashboard: AttendanceDashboardView | undefined }): ReactNode => {
  if (dashboard === undefined) return null;
  const { expected, present, late, absencePendingExplanation } = dashboard;
  const notYet = Math.max(0, expected - present - absencePendingExplanation);
  const share = (part: number): string | undefined => {
    const percent = percentOf(part, expected);
    return percent === undefined ? undefined : `${String(percent)}%`;
  };
  return (
    <KpiGrid cols={{ base: 2, md: 3, lg: 6 }}>
      <StatCard label={t('admin.attendanceOverview.expected')} value={expected} />
      <StatCard
        label={t('admin.attendanceOverview.atWork')}
        value={present}
        hint={share(present)}
      />
      <StatCard
        label={t('admin.attendanceOverview.late')}
        value={late}
        hint={share(late)}
        tone={late > 0 ? 'warning' : 'default'}
      />
      <StatCard
        label={t('admin.attendanceOverview.absent')}
        value={absencePendingExplanation}
        tone={absencePendingExplanation > 0 ? 'danger' : 'default'}
      />
      <StatCard label={t('admin.home.day.notYet')} value={notYet} />
      <StatCard
        label={t('admin.attendanceOverview.missedPunches')}
        value={dashboard.missedPunches ?? DASH}
        hint={t('admin.attendanceOverview.lastTwoWeeks')}
        tone={(dashboard.missedPunches ?? 0) > 0 ? 'danger' : 'default'}
      />
    </KpiGrid>
  );
};

export interface DayOfWeek {
  readonly date: string;
  readonly dashboard: AttendanceDashboardView | undefined;
}

/** One day's bar: its share, or "Off" when nobody was expected, or a dash when unread. */
const Bar = ({
  t,
  language,
  one,
  chosen,
}: AttendanceProps & {
  readonly language: Language;
  readonly one: DayOfWeek;
  readonly chosen: boolean;
}): ReactNode => {
  const percent =
    one.dashboard === undefined
      ? undefined
      : percentOf(one.dashboard.present, one.dashboard.expected);
  const label =
    one.dashboard === undefined
      ? DASH
      : percent === undefined
        ? t('admin.attendanceOverview.off')
        : `${String(percent)}%`;
  return (
    <li
      className="flex h-full flex-1 flex-col items-center justify-end gap-1"
      aria-label={`${longDay(one.date, language)}: ${label}`}
    >
      <span
        className={`text-xs tabular-nums ${chosen ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}
        aria-hidden="true"
      >
        {label}
      </span>
      <span
        aria-hidden="true"
        className={`work-grow w-full rounded-t-md ${chosen ? 'bg-primary' : 'bg-primary/35'}`}
        style={{ height: `${String(Math.max(2, ((percent ?? 0) / 100) * 150))}px` }}
      />
    </li>
  );
};

/**
 * The share of the people expected who came in, for each of the seven days ending on the chosen
 * one. A day nobody was expected (a day off) reads "Off"; a day that could not be read reads "—".
 */
export const WeekChart = ({
  t,
  language,
  week,
}: AttendanceProps & {
  readonly language: Language;
  readonly week: readonly DayOfWeek[];
}): ReactNode => {
  const last = week.length - 1;
  return (
    <Card className="flex flex-col gap-4 rounded-2xl p-5">
      <div>
        <h2 className="font-display text-lg font-semibold">{t('admin.attendanceOverview.week')}</h2>
        <p className="text-sm text-muted-foreground">{t('admin.attendanceOverview.weekLead')}</p>
      </div>
      <ol className="flex h-48 items-end gap-2 border-b border-border">
        {week.map((one, index) => (
          <Bar key={one.date} t={t} language={language} one={one} chosen={index === last} />
        ))}
      </ol>
      <ol className="-mt-2 flex gap-2 text-xs text-muted-foreground" aria-hidden="true">
        {week.map((one, index) => (
          <li
            key={one.date}
            className={`flex-1 text-center ${index === last ? 'font-semibold text-foreground' : ''}`}
          >
            {weekday(one.date, language)}
          </li>
        ))}
      </ol>
    </Card>
  );
};

/** The chosen day as a ring of the people in, and how the day splits. */
export const DayRing = ({
  t,
  dashboard,
}: AttendanceProps & { readonly dashboard: AttendanceDashboardView | undefined }): ReactNode => {
  if (dashboard === undefined) return null;
  const { expected, present, late, absencePendingExplanation } = dashboard;
  const parts = [
    { key: 'onTime', value: Math.max(0, present - late), dot: 'bg-primary' },
    { key: 'late', value: late, dot: 'bg-warning' },
    { key: 'absent', value: absencePendingExplanation, dot: 'bg-destructive' },
    {
      key: 'notYet',
      value: Math.max(0, expected - present - absencePendingExplanation),
      dot: 'bg-muted-foreground/30',
    },
  ];
  return (
    <Card className="flex flex-col gap-4 rounded-2xl p-5">
      <CardHeading title={t('admin.attendanceOverview.theDay')} />
      <div className="flex flex-1 flex-col items-center gap-6 sm:flex-row">
        <Ring
          share={expected > 0 ? present / expected : 0}
          label={fill(t('admin.attendanceOverview.ringLabel'), { present, expected })}
        >
          <span className="font-display text-3xl font-semibold tabular-nums">{present}</span>
          <span className="text-xs text-muted-foreground">
            {fill(t('admin.home.ofExpected'), { expected })}
          </span>
        </Ring>
        <ul className="flex w-full flex-1 flex-col gap-2.5 text-sm">
          {parts.map((part) => (
            <li key={part.key} className="flex items-center gap-2">
              <span aria-hidden="true" className={`size-2.5 rounded-full ${part.dot}`} />
              <span className="flex-1">{t(`admin.home.day.${part.key}`)}</span>
              <span className="font-semibold tabular-nums">{part.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
};

const SHOWN = 6;
const HEAD = 'px-3 py-2 text-start text-xs font-semibold text-muted-foreground';
const COLUMNS = ['employee', 'whatHappened', 'day', 'howSerious'] as const;

const ExceptionRow = ({
  t,
  language,
  jobs,
  exception,
}: AttendanceProps & {
  readonly language: Language;
  readonly exception: AttendanceExceptionView;
}): ReactNode => (
  <tr className="border-t border-border">
    <td className="px-3 py-2.5">
      <JobName job={jobs?.get(exception.employmentId)} employmentId={exception.employmentId} />
    </td>
    <td className="px-3 py-2.5">
      <span className="flex flex-col">
        <Verdict t={t} kind={exception.kind} />
        {exception.minutes === undefined || exception.minutes === 0 ? null : (
          <span className="text-xs text-muted-foreground">{minutes(t, exception.minutes)}</span>
        )}
      </span>
    </td>
    <td className="whitespace-nowrap px-3 py-2.5">
      <Isolated>{longDay(exception.attendanceDate, language)}</Isolated>
    </td>
    <td className="px-3 py-2.5">
      <Term
        t={t}
        group="severity"
        value={exception.severity}
        tone={SEVERITY_TONE[exception.severity]}
      />
    </td>
    <td className="px-3 py-2.5 text-end">
      <a
        href={dayHref(exception.employmentId, exception.attendanceDate, language)}
        className="font-medium text-primary hover:underline"
      >
        {t('admin.attendanceOverview.open')}
      </a>
    </td>
  </tr>
);

/** The open exceptions, newest first, each opening its day. */
export const ExceptionsTable = ({
  t,
  language,
  jobs,
  exceptions,
}: AttendanceProps & {
  readonly language: Language;
  readonly exceptions: Listing<AttendanceExceptionView> | undefined;
}): ReactNode => {
  if (exceptions === undefined) return null;
  const all =
    exceptions.total > SHOWN
      ? {
          action: {
            href: `/attendance?view=exceptions&lang=${language}`,
            label: t('admin.attendanceView.allExceptions').replace(
              '{count}',
              String(exceptions.total),
            ),
          },
        }
      : {};
  return (
    <Card className="flex flex-col gap-3 rounded-2xl p-5">
      <CardHeading title={t('admin.attendanceView.fixThese')} {...all} />
      {exceptions.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('attendance.label.noExceptions')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] border-collapse text-sm">
            <thead>
              <tr>
                {COLUMNS.map((column) => (
                  <th key={column} className={HEAD}>
                    {t(`admin.attendanceOverview.${column}`)}
                  </th>
                ))}
                <th className={HEAD}>
                  <span className="sr-only">{t('admin.attendanceOverview.open')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {exceptions.items.slice(0, SHOWN).map((exception) => (
                <ExceptionRow
                  key={exception.exceptionId}
                  t={t}
                  language={language}
                  jobs={jobs}
                  exception={exception}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
};
