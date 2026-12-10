import type { ReactNode } from 'react';
import type { AttendanceExceptionView } from '@work/attendance/contracts';

import type { JobPerson } from '../shell/choices';
import { PageNumbers } from '../shell/page-numbers';
import { UiIcon } from '../shell/ui-icons';

import { minutes } from './exact';
import { Isolated, Verdict, type AttendanceProps } from './frame';
import type { Language } from './locale';
import { longDay } from './overview';
import type { FixPage } from './overview-data';
import { OpenDay, PersonCell } from './overview-people';
import { dayHref } from './register';

/**
 * "Fix these" on the Overview (owner mockup, 10 Dec 2026): the open exceptions, ten a page with
 * page numbers ("add page number to navigate on fix these"), each opening its day. The pages are the
 * server's own, so page 7 of 12 is exactly the seventh ten the Exceptions view would list.
 */

const HEAD = 'px-4 py-3 text-start text-sm font-semibold';
const COLUMNS = ['employee', 'whatHappened', 'day', 'howSerious'] as const;

const SEVERITY_CLASS: Readonly<Record<string, string>> = {
  blocking: 'work-pill-danger',
  warning: 'work-pill-warning',
  information: 'work-pill-muted',
};

const Severity = ({ t, value }: AttendanceProps & { readonly value: string }): ReactNode => (
  <span
    className={`${SEVERITY_CLASS[value] ?? 'work-pill-muted'} inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap`}
  >
    {value === 'information' ? null : <UiIcon name="alert" size={14} />}
    {t(`attendance.severity.${value}`)}
  </span>
);

const FixRow = ({
  t,
  language,
  jobs,
  exception,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly exception: AttendanceExceptionView;
}): ReactNode => (
  <tr className="border-t border-border">
    <td className="px-4 py-3">
      <PersonCell job={jobs.get(exception.employmentId)} employmentId={exception.employmentId} />
    </td>
    <td className="px-4 py-3">
      <span className="flex flex-col">
        <Verdict t={t} kind={exception.kind} />
        {exception.minutes === undefined || exception.minutes === 0 ? null : (
          <span className="text-xs text-muted-foreground">{minutes(t, exception.minutes)}</span>
        )}
      </span>
    </td>
    <td className="px-4 py-3 whitespace-nowrap">
      <Isolated>{longDay(exception.attendanceDate, language)}</Isolated>
    </td>
    <td className="px-4 py-3">
      <Severity t={t} value={exception.severity} />
    </td>
    <td className="px-4 py-3 text-end">
      <OpenDay t={t} href={dayHref(exception.employmentId, exception.attendanceDate, language)} />
    </td>
  </tr>
);

const FixHeading = ({
  t,
  language,
  total,
}: AttendanceProps & { readonly language: Language; readonly total: number }): ReactNode => (
  <div className="flex items-center gap-3 px-5 pt-5 pb-3">
    <h2 className="font-display flex-1 text-lg font-bold">{t('admin.attendanceView.fixThese')}</h2>
    {total === 0 ? null : (
      <a
        href={`/attendance?view=exceptions&lang=${language}`}
        className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
      >
        {t('admin.attendanceView.allExceptions').replace('{count}', String(total))}
        <UiIcon name="arrowRight" size={16} className="rtl:-scale-x-100" />
      </a>
    )}
  </div>
);

export const FixThese = ({
  t,
  language,
  jobs,
  fix,
  pageHref,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly fix: FixPage | undefined;
  readonly pageHref: (page: number) => string;
}): ReactNode => {
  if (fix === undefined) return null;
  return (
    <section
      id="fix-these"
      className="work-panel overflow-hidden rounded-2xl border border-border bg-card"
    >
      <FixHeading t={t} language={language} total={fix.position.total} />
      {fix.items.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted-foreground">
          {t('attendance.label.noExceptions')}
        </p>
      ) : (
        <div className="overflow-x-auto px-5 pb-2">
          <table className="w-full min-w-[40rem] border-collapse text-sm">
            <thead>
              <tr className="work-tone-rose">
                {COLUMNS.map((column) => (
                  <th key={column} className={`${HEAD} first:rounded-s-lg`}>
                    {t(`admin.attendanceOverview.${column}`)}
                  </th>
                ))}
                <th className={`${HEAD} rounded-e-lg`}>
                  <span className="sr-only">{t('admin.attendanceOverview.open')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {fix.items.map((exception) => (
                <FixRow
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
      {fix.position.total === 0 ? null : (
        <PageNumbers t={t} language={language} position={fix.position} href={pageHref} />
      )}
    </section>
  );
};
