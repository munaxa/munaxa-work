import type { ReactNode } from 'react';
import type { AttendanceExceptionView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import type { JobPerson } from '../shell/choices';
import { positionOf, type PagePosition } from '../shell/page-numbers';

import { minutes } from './exact';
import { KINDS } from './exception-controls';
import { Isolated, Verdict, type AttendanceProps } from './frame';
import type { Language } from './locale';
import { PersonCell } from './overview-people';
import { dayHref } from './register';
import {
  Choose,
  DateRange,
  FilterRow,
  filtersFrom,
  Head,
  ListPanel,
  pageNumberOf,
  personOptions,
  Pill,
  RowActions,
  RowButton,
  viewHref,
  type Parameter,
  type PillTone,
} from './view-frame';

/**
 * Attendance > Exceptions (owner mockup, 10 Dec 2026): the filters, the exceptions ten a page with
 * page numbers, and "Needs attention", the three most serious still open.
 *
 * The State filter starts on Open, the queue HR works through; Resolved and Waived look back. A
 * superseded exception (replaced by a recalculation) is never listed: it is history, and the
 * mockup's four "late" rows for one person were exactly that. There is no exceptions export yet,
 * so the row carries no Download Excel button; the day report is on Days.
 */

const SIZE = 10;
const FILTERS = ['fromDate', 'toDate', 'employmentId', 'severity', 'state', 'kind'] as const;
const STATES = ['open', 'resolved', 'waived'] as const;
const SEVERITIES = ['blocking', 'warning', 'information'] as const;

export const SEVERITY_PILL: Readonly<Record<string, { tone: PillTone; icon?: 'alert' | 'info' }>> =
  {
    blocking: { tone: 'red', icon: 'alert' },
    warning: { tone: 'amber', icon: 'alert' },
    information: { tone: 'sky', icon: 'info' },
  };

const STATE_TONE: Readonly<Record<string, PillTone>> = {
  open: 'lavender',
  resolved: 'green',
  waived: 'muted',
};

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

export interface ExceptionsList {
  readonly filters: Readonly<Record<string, string>>;
  readonly items: readonly AttendanceExceptionView[] | undefined;
  readonly position: PagePosition | undefined;
  readonly attention: readonly AttendanceExceptionView[];
}

export const loadExceptionsList = async (parameter: Parameter): Promise<ExceptionsList> => {
  const filters = filtersFrom(parameter, FILTERS);
  const page = pageNumberOf(parameter('page'));
  const state = (STATES as readonly string[]).includes(filters['state'] ?? '')
    ? (filters['state'] ?? 'open')
    : 'open';
  const query = new URLSearchParams({ ...filters, state, page: String(page), size: String(SIZE) });
  const [found, attention] = await Promise.all([
    apiRead<Paged<AttendanceExceptionView>>(`/attendance/exceptions?${query.toString()}`),
    apiRead<Paged<AttendanceExceptionView>>(
      '/attendance/exceptions?state=open&order=severity&page=1&size=3',
    ),
  ]);
  return {
    filters,
    items: found?.items,
    position: found === undefined ? undefined : positionOf(page, SIZE, found.total),
    attention: attention?.items ?? [],
  };
};

export const SeverityPill = ({
  t,
  value,
}: AttendanceProps & { readonly value: string }): ReactNode => (
  <Pill tone={SEVERITY_PILL[value]?.tone ?? 'muted'} icon={SEVERITY_PILL[value]?.icon}>
    {t(`attendance.severity.${value}`)}
  </Pill>
);

const ExceptionFilters = ({
  t,
  language,
  jobs,
  filters,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly filters: Readonly<Record<string, string>>;
}): ReactNode => (
  <FilterRow t={t} view="exceptions" language={language}>
    <DateRange t={t} from={filters['fromDate']} to={filters['toDate']} />
    <Choose
      t={t}
      name="employmentId"
      label={t('admin.attendanceList.employee')}
      value={filters['employmentId']}
      icon="users"
      options={personOptions(jobs)}
    />
    <Choose
      t={t}
      name="severity"
      label={t('admin.attendanceOverview.howSerious')}
      value={filters['severity']}
      icon="layers"
      options={SEVERITIES.map((value) => ({ value, label: t(`attendance.severity.${value}`) }))}
    />
    <Choose
      t={t}
      name="state"
      label={t('admin.attendanceList.openState')}
      value={filters['state'] === 'open' ? undefined : filters['state']}
      icon="tag"
      options={STATES.filter((value) => value !== 'open').map((value) => ({
        value,
        label: t(`attendance.exceptionState.${value}`),
      }))}
    />
    <Choose
      t={t}
      name="kind"
      label={t('admin.attendanceList.exceptionType')}
      value={filters['kind']}
      icon="listChecks"
      options={KINDS.map((value) => ({ value, label: t(`attendance.exception.${value}`) }))}
    />
  </FilterRow>
);

const ExceptionRow = ({
  t,
  language,
  jobs,
  exception,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly exception: AttendanceExceptionView;
}): ReactNode => {
  const job = jobs.get(exception.employmentId);
  const open = dayHref(exception.employmentId, exception.attendanceDate, language);
  return (
    <tr className="border-t border-border align-middle">
      <td className="px-3 py-3">
        <PersonCell job={job} employmentId={exception.employmentId} />
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        <Isolated>{exception.attendanceDate}</Isolated>
      </td>
      <td className="max-w-64 px-3 py-3">
        <Verdict t={t} kind={exception.kind} />
      </td>
      <td className="px-3 py-3">
        <SeverityPill t={t} value={exception.severity} />
      </td>
      <td className="px-3 py-3">
        <Pill tone={STATE_TONE[exception.state] ?? 'muted'}>
          {t(`attendance.exceptionState.${exception.state}`)}
        </Pill>
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        {exception.minutes === undefined || exception.minutes === 0
          ? '—'
          : minutes(t, exception.minutes)}
      </td>
      <RowActions
        href={open}
        label={t(
          exception.state === 'open' ? 'admin.attendanceList.review' : 'admin.attendanceList.view',
        )}
        strong={false}
        menuLabel={`${t('admin.attendanceList.actions')}: ${job?.name ?? job?.number ?? ''}`}
        links={[
          { href: open, label: t('admin.attendanceOverview.open') },
          {
            href: viewHref('exceptions', language, { employmentId: exception.employmentId }, 1),
            label: t('admin.attendanceList.onlyThisPerson'),
          },
          {
            href: viewHref('exceptions', language, { kind: exception.kind }, 1),
            label: t('admin.attendanceList.onlyThisKind'),
          },
        ]}
      />
    </tr>
  );
};

/** The three most serious open exceptions, each with its Review button. */
const NeedsAttention = ({
  t,
  language,
  jobs,
  attention,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly attention: readonly AttendanceExceptionView[];
}): ReactNode => (
  <section className="work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
    <div>
      <h2 className="font-display text-lg font-bold">{t('admin.attendanceList.needsAttention')}</h2>
      <p className="text-sm text-muted-foreground">
        {t('admin.attendanceList.needsAttentionLead')}
      </p>
    </div>
    {attention.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('attendance.label.noExceptions')}</p>
    ) : (
      <ul className="flex flex-col gap-3">
        {attention.map((exception) => (
          <li
            key={exception.exceptionId}
            className={`work-tone-${SEVERITY_PILL[exception.severity]?.tone ?? 'rose'} flex flex-col gap-2 rounded-xl p-3`}
          >
            <span className="flex items-start justify-between gap-2">
              <PersonCell
                job={jobs.get(exception.employmentId)}
                employmentId={exception.employmentId}
              />
              <SeverityPill t={t} value={exception.severity} />
            </span>
            <span className="flex items-center justify-between gap-2 text-sm">
              <Verdict t={t} kind={exception.kind} />
              <RowButton
                href={dayHref(exception.employmentId, exception.attendanceDate, language)}
                label={t('admin.attendanceList.review')}
                strong
              />
            </span>
          </li>
        ))}
      </ul>
    )}
  </section>
);

const COLUMNS = ['employee', 'date', 'found', 'severity', 'state', 'minutes'] as const;

export const ExceptionsView = ({
  t,
  language,
  jobs,
  list,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: ExceptionsList;
}): ReactNode => (
  <>
    <ExceptionFilters t={t} language={language} jobs={jobs} filters={list.filters} />
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <ListPanel
        t={t}
        language={language}
        position={list.position}
        href={(page) => viewHref('exceptions', language, list.filters, page)}
        empty={
          list.items === undefined
            ? t('admin.attendanceOverview.listUnavailable')
            : list.items.length === 0
              ? t('attendance.label.noExceptions')
              : undefined
        }
      >
        <table className="w-full min-w-[52rem] border-collapse text-sm">
          <Head
            labels={[...COLUMNS.map((column) => t(`admin.attendanceList.column.${column}`)), '']}
          />
          <tbody>
            {(list.items ?? []).map((exception) => (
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
      </ListPanel>
      <NeedsAttention t={t} language={language} jobs={jobs} attention={list.attention} />
    </div>
  </>
);
