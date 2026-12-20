import type { ReactNode } from 'react';
import type { AttendanceExceptionView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import type { JobPerson } from '../shell/choices';
import { positionOf, type PagePosition } from '../shell/page-numbers';

import { minutes } from './exact';
import { FIX_KINDS, KINDS } from './exception-controls';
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
  viewHref,
  type Parameter,
  type PillTone,
} from './view-frame';

/**
 * Attendance > To fix > Marks (owner test 20 Dec 2026): late arrivals, early departures, overtime,
 * absences and the like, ten a page with filters. Missing punches are not here: they are the
 * "To fix" list (to-fix-view.tsx), the work HR has to do.
 *
 * The State filter starts on Open, the queue HR works through; Resolved and Waived look back. A
 * superseded exception (replaced by a recalculation) is never listed: it is history, and the
 * mockup's four "late" rows for one person were exactly that. There is no exceptions export yet,
 * so the row carries no Download Excel button; the day report is on Days.
 */

const SIZE = 10;
const FILTERS = ['fromDate', 'toDate', 'employmentId', 'severity', 'state', 'kind'] as const;
const STATES = ['open', 'resolved', 'waived'] as const;
const FIXES: readonly string[] = FIX_KINDS;
const MARK_KINDS: readonly string[] = KINDS.filter((kind) => !FIXES.includes(kind));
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
}

export const loadExceptionsList = async (parameter: Parameter): Promise<ExceptionsList> => {
  const filters = filtersFrom(parameter, FILTERS);
  const page = pageNumberOf(parameter('page'));
  const state = (STATES as readonly string[]).includes(filters['state'] ?? '')
    ? (filters['state'] ?? 'open')
    : 'open';
  const kind = MARK_KINDS.includes(filters['kind'] ?? '')
    ? (filters['kind'] ?? '')
    : MARK_KINDS.join(',');
  const query = new URLSearchParams({
    ...filters,
    kind,
    state,
    page: String(page),
    size: String(SIZE),
  });
  const found = await apiRead<Paged<AttendanceExceptionView>>(
    `/attendance/exceptions?${query.toString()}`,
  );
  return {
    filters: { ...filters, part: 'marks' },
    items: found?.items,
    position: found === undefined ? undefined : positionOf(page, SIZE, found.total),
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
    <input type="hidden" name="part" value="marks" />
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
      options={MARK_KINDS.map((value) => ({ value, label: t(`attendance.exception.${value}`) }))}
    />
  </FilterRow>
);

const rowLinks = (
  t: AttendanceProps['t'],
  language: Language,
  exception: AttendanceExceptionView,
  open: string,
): readonly { readonly href: string; readonly label: string }[] => [
  { href: open, label: t('admin.attendanceOverview.open') },
  {
    href: viewHref(
      'exceptions',
      language,
      { part: 'marks', employmentId: exception.employmentId },
      1,
    ),
    label: t('admin.attendanceList.onlyThisPerson'),
  },
  {
    href: viewHref('exceptions', language, { part: 'marks', kind: exception.kind }, 1),
    label: t('admin.attendanceList.onlyThisKind'),
  },
];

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
        links={rowLinks(t, language, exception, open)}
      />
    </tr>
  );
};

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
  </>
);
