import type { ReactNode } from 'react';
import type { AttendanceDashboardView } from '@work/attendance/contracts';

import { Ring } from '../home/today';
import { UiIcon } from '../shell/ui-icons';
import { Isolated, type AttendanceProps } from './frame';
import type { Language } from './locale';

/**
 * Attendance's Overview (owner pick 9 Dec 2026; restyled from the owner's mockup 10 Dec 2026): the
 * day stepper, the last seven days as a line, and the day as a ring. The tiles are in
 * `overview-tiles.tsx`, the lists in `overview-people.tsx` and "Fix these" in `overview-fix.tsx`.
 * Every figure is Attendance's own dashboard, read once per day shown; the only arithmetic here is
 * shares of the expected count and the "not in yet" remainder the home card already uses.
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

const ARROW =
  'inline-flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground';

/** The previous and next day around the chosen one, with the day between; no "next" past today. */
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
  return (
    <nav
      aria-label={t('admin.attendanceOverview.chooseDay')}
      className="inline-flex h-11 items-center rounded-xl border border-border bg-card"
    >
      <a
        href={href(shiftDate(date, -1))}
        className={ARROW}
        aria-label={t('admin.attendanceOverview.previousDay')}
      >
        <UiIcon name="chevronLeft" size={18} className="rtl:-scale-x-100" />
      </a>
      <span className="flex items-center gap-2 px-1 text-sm font-semibold">
        <UiIcon name="calendar" size={18} className="text-primary" />
        <Isolated>{longDay(date, language)}</Isolated>
      </span>
      {date < today ? (
        <a
          href={href(shiftDate(date, 1))}
          className={ARROW}
          aria-label={t('admin.attendanceOverview.nextDay')}
        >
          <UiIcon name="chevronRight" size={18} className="rtl:-scale-x-100" />
        </a>
      ) : (
        <span className={`${ARROW} opacity-40`} aria-hidden="true">
          <UiIcon name="chevronRight" size={18} className="rtl:-scale-x-100" />
        </span>
      )}
    </nav>
  );
};

export interface DayOfWeek {
  readonly date: string;
  readonly dashboard: AttendanceDashboardView | undefined;
}

/** One day's share in words: its percent, "Off" when nobody was expected, "—" when unread. */
const shareText = (t: (key: string) => string, one: DayOfWeek): string => {
  if (one.dashboard === undefined) return '—';
  const percent = percentOf(one.dashboard.present, one.dashboard.expected);
  return percent === undefined ? t('admin.attendanceOverview.off') : `${String(percent)}%`;
};

const CHART = { width: 560, height: 180, left: 44, right: 16, top: 10, bottom: 10 } as const;
const GRID = [100, 75, 50, 25, 0] as const;

/** The points of the line: x across the week, y the share (0 for a day off or unread). */
export const linePoints = (week: readonly DayOfWeek[]): readonly (readonly [number, number])[] => {
  const span = CHART.width - CHART.left - CHART.right;
  const step = week.length > 1 ? span / (week.length - 1) : 0;
  const tall = CHART.height - CHART.top - CHART.bottom;
  return week.map((one, index) => {
    const percent =
      one.dashboard === undefined
        ? 0
        : (percentOf(one.dashboard.present, one.dashboard.expected) ?? 0);
    const y = CHART.top + tall * (1 - Math.min(100, percent) / 100);
    return [CHART.left + index * step, y] as const;
  });
};

const yOf = (percent: number): number =>
  CHART.top + (CHART.height - CHART.top - CHART.bottom) * (1 - percent / 100);

/** The line, the shaded area under it, and the grid it sits on. */
const WeekLine = ({ week }: { readonly week: readonly DayOfWeek[] }): ReactNode => {
  const points = linePoints(week);
  const line = points.map(([x, y]) => `${String(x)},${String(y)}`).join(' ');
  const first = points[0];
  const last = points[points.length - 1];
  const floor = yOf(0);
  const area =
    first === undefined || last === undefined
      ? ''
      : `${String(first[0])},${String(floor)} ${line} ${String(last[0])},${String(floor)}`;
  return (
    <svg
      viewBox={`0 0 ${String(CHART.width)} ${String(CHART.height)}`}
      className="h-auto w-full overflow-visible"
      aria-hidden="true"
    >
      {GRID.map((percent) => (
        <g key={percent}>
          <line
            x1={CHART.left}
            x2={CHART.width - CHART.right}
            y1={yOf(percent)}
            y2={yOf(percent)}
            className="stroke-border"
            strokeDasharray={percent === 0 ? undefined : '3 4'}
          />
          <text x={0} y={yOf(percent) + 4} className="fill-muted-foreground text-[11px]">
            {`${String(percent)}%`}
          </text>
        </g>
      ))}
      <polygon points={area} className="work-chart-area" />
      <polyline points={line} fill="none" strokeWidth={2.5} className="work-chart-line" />
      {points.map(([x, y], index) => (
        <circle key={week[index]?.date ?? index} cx={x} cy={y} r={5} className="work-chart-dot" />
      ))}
    </svg>
  );
};

/**
 * The share of the people expected who came in, for each of the seven days ending on the chosen
 * one, as a line (owner mockup, 10 Dec 2026). The figures are also listed for screen readers.
 */
export const WeekChart = ({
  t,
  language,
  week,
}: AttendanceProps & {
  readonly language: Language;
  readonly week: readonly DayOfWeek[];
}): ReactNode => (
  <section className="work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
    <div>
      <h2 className="font-display text-lg font-bold">{t('admin.attendanceOverview.week')}</h2>
      <p className="text-sm text-muted-foreground">{t('admin.attendanceOverview.weekLead')}</p>
    </div>
    <div dir="ltr" className={language === 'ar' ? '-scale-x-100' : ''}>
      <WeekLine week={week} />
    </div>
    <ol
      className="flex justify-between gap-1 ps-10 pe-2 text-xs text-muted-foreground"
      aria-label={t('admin.attendanceOverview.week')}
    >
      {week.map((one, index) => (
        <li
          key={one.date}
          className={`flex-1 text-center ${index === week.length - 1 ? 'font-semibold text-foreground' : ''}`}
        >
          <span aria-hidden="true">{weekday(one.date, language)}</span>
          <span className="sr-only">{`${longDay(one.date, language)}: ${shareText(t, one)}`}</span>
        </li>
      ))}
    </ol>
  </section>
);

/** The chosen day as a ring of the people in, and how the day splits. */
export const DayRing = ({
  t,
  dashboard,
}: AttendanceProps & { readonly dashboard: AttendanceDashboardView | undefined }): ReactNode => {
  if (dashboard === undefined) return null;
  const { expected, present, late, absencePendingExplanation } = dashboard;
  const parts = [
    { key: 'onTime', value: Math.max(0, present - late), dot: 'bg-[var(--work-green-ink)]' },
    { key: 'late', value: Math.min(late, present), dot: 'bg-[var(--work-amber-ink)]' },
    { key: 'absent', value: absencePendingExplanation, dot: 'bg-[var(--work-red-ink)]' },
    {
      key: 'notYet',
      value: Math.max(0, expected - present - absencePendingExplanation),
      dot: 'bg-muted-foreground/40',
    },
  ];
  return (
    <section className="work-panel work-day-panel flex flex-col gap-4 rounded-2xl border p-5">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="work-tone-rose inline-flex size-11 items-center justify-center rounded-xl text-[var(--work-ink)]"
        >
          <UiIcon name="calendar" size={22} />
        </span>
        <div>
          <h2 className="font-display text-lg font-bold">{t('admin.attendanceOverview.theDay')}</h2>
          <p className="text-sm text-muted-foreground">
            {t('admin.attendanceOverview.theDayLead')}
          </p>
        </div>
      </div>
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
        <ul className="flex w-full flex-1 flex-col gap-2 text-sm sm:border-s sm:border-border sm:ps-6">
          {parts.map((part) => (
            <li
              key={part.key}
              className="work-legend-row flex items-center gap-3 rounded-xl px-4 py-2.5"
            >
              <span aria-hidden="true" className={`size-2.5 rounded-full ${part.dot}`} />
              <span className="flex-1">{t(`admin.home.day.${part.key}`)}</span>
              <span className="font-semibold tabular-nums">{part.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};
