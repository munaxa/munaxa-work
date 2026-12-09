import type { ReactNode } from 'react';
import type { AttendanceExceptionView } from '@work/attendance/contracts';

import { JobName } from '../shell/job-name';
import { Isolated, Term, Verdict, type AttendanceProps } from './frame';
import { day } from './exact';
import type { Language } from './locale';
import { dayHref } from './register';
import { SEVERITY_TONE } from './tones';
import type { Listing } from './api';

/**
 * The layout of the redesigned Attendance screen (owner-approved 2026-11-30, step 3 of 6).
 *
 * The eight sections the register used to stack down one page become four views behind tabs, and
 * the open exceptions — the work — stay in view beside whichever one is open. A view is a link
 * (`?view=`), not client state: the address says what is shown, it works without a script, and
 * the back button returns to the view the reader left.
 */

export const VIEWS = ['overview', 'exceptions', 'days', 'corrections', 'setup'] as const;
export type View = (typeof VIEWS)[number];

export const viewOf = (requested: string | undefined): View =>
  VIEWS.find((view) => view === requested) ?? 'overview';

const viewHref = (view: View, language: Language): string =>
  `/attendance?view=${view}&lang=${language}`;

/**
 * The views as coloured buttons (owner test 9 Dec): the rail now has one Attendance entry, and the
 * page itself offers every part of attendance, Clock-in areas included. Each part keeps its own
 * colour; the open one is filled, the others tinted.
 */
const VIEW_COLOURS: Record<View | 'workSites', { readonly on: string; readonly off: string }> = {
  // The page's own first view (owner pick 9 Dec 2026) wears Work's maroon.
  overview: {
    on: 'bg-primary text-primary-foreground',
    off: 'bg-primary/10 text-primary hover:bg-primary/15',
  },
  exceptions: {
    on: 'bg-amber-600 text-white',
    off: 'bg-amber-50 text-amber-900 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-100',
  },
  days: {
    on: 'bg-teal-700 text-white',
    off: 'bg-teal-50 text-teal-900 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-100',
  },
  corrections: {
    on: 'bg-violet-700 text-white',
    off: 'bg-violet-50 text-violet-900 hover:bg-violet-100 dark:bg-violet-950 dark:text-violet-100',
  },
  setup: {
    on: 'bg-sky-700 text-white',
    off: 'bg-sky-50 text-sky-900 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-100',
  },
  workSites: {
    on: 'bg-emerald-700 text-white',
    off: 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-100',
  },
};

const BUTTON =
  'inline-flex items-center rounded-xl px-4 py-2 text-sm font-semibold shadow-sm transition-colors';

export const ViewTabs = ({
  t,
  language,
  current,
  workSites = false,
}: AttendanceProps & {
  readonly language: Language;
  readonly current: View | 'workSites';
  /** Whether the reader may open Clock-in areas (`attendance.policy.manage`). */
  readonly workSites?: boolean;
}): ReactNode => (
  <nav aria-label={t('admin.attendanceView.views')}>
    <ul className="flex flex-wrap gap-2">
      {VIEWS.map((view) => (
        <li key={view}>
          <a
            href={viewHref(view, language)}
            aria-current={view === current ? 'page' : undefined}
            className={`${BUTTON} ${view === current ? VIEW_COLOURS[view].on : VIEW_COLOURS[view].off}`}
          >
            {t(`admin.attendanceView.view.${view}`)}
          </a>
        </li>
      ))}
      {workSites ? (
        <li>
          <a
            href={`/attendance/work-sites?lang=${language}`}
            aria-current={current === 'workSites' ? 'page' : undefined}
            className={`${BUTTON} ${
              current === 'workSites' ? VIEW_COLOURS.workSites.on : VIEW_COLOURS.workSites.off
            }`}
          >
            {t('admin.nav.workSites')}
          </a>
        </li>
      ) : null}
    </ul>
  </nav>
);

/**
 * Days whose inputs moved after they were calculated, said where it cannot be missed.
 *
 * Event delivery is at-most-once, so a stale day is found by asking, and the count is the server's.
 * Nothing is shown when there are none, or when the count could not be read.
 */
export const RecalculationNotice = ({
  t,
  awaiting,
  action,
}: AttendanceProps & {
  readonly awaiting: number | undefined;
  readonly action: ReactNode;
}): ReactNode =>
  awaiting === undefined || awaiting === 0 ? null : (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3"
    >
      <span className="flex-1 text-sm text-foreground">
        {t('admin.attendanceView.awaiting').replace('{count}', String(awaiting))}
      </span>
      {action}
    </div>
  );

const FIX_SHOWN = 5;

/** The open exceptions, most recent first, each opening the day it belongs to. */
export const FixThese = ({
  t,
  language,
  jobs,
  exceptions,
}: AttendanceProps & {
  readonly language: Language;
  readonly exceptions: Listing<AttendanceExceptionView> | undefined;
}): ReactNode => {
  if (exceptions === undefined) return null;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-semibold">{t('admin.attendanceView.fixThese')}</h2>
      {exceptions.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('attendance.label.noExceptions')}</p>
      ) : (
        <ul className="flex flex-col">
          {exceptions.items.slice(0, FIX_SHOWN).map((exception) => (
            <li
              key={exception.exceptionId}
              className="border-t border-border py-3 first:border-t-0"
            >
              <a
                href={dayHref(exception.employmentId, exception.attendanceDate, language)}
                className="flex flex-col gap-1 hover:text-primary"
              >
                <JobName
                  job={jobs?.get(exception.employmentId)}
                  employmentId={exception.employmentId}
                />
                <Verdict t={t} kind={exception.kind} />
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Isolated>{day(exception.attendanceDate)}</Isolated>
                  <Term
                    t={t}
                    group="severity"
                    value={exception.severity}
                    tone={SEVERITY_TONE[exception.severity]}
                  />
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {exceptions.total > FIX_SHOWN ? (
        <a href={viewHref('exceptions', language)} className="text-sm font-medium text-primary">
          {t('admin.attendanceView.allExceptions').replace('{count}', String(exceptions.total))}
        </a>
      ) : null}
    </section>
  );
};
