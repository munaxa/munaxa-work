import type { ReactNode } from 'react';
import type { AttendanceExceptionView, CorrectionView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import type { JobPerson } from '../shell/choices';
import { positionOf, type PagePosition } from '../shell/page-numbers';
import { holds, type SessionProfile } from '../shell/session-profile';

import { FIX_KINDS } from './exception-controls';
import { ExceptionsView, loadExceptionsList, type ExceptionsList } from './exceptions-view';
import type { AttendanceProps } from './frame';
import type { Language } from './locale';
import { PersonCell } from './overview-people';
import { FixPanel, sentence } from './to-fix-panel';
import { AlsoToFix } from './to-fix-aside';
import { dayHref } from './register';
import {
  DateRange,
  Choose,
  FilterRow,
  filtersFrom,
  Head,
  ListPanel,
  pageNumberOf,
  personOptions,
  Pill,
  RowButton,
  viewHref,
  type Parameter,
} from './view-frame';

/**
 * Attendance > To fix (owner test 20 Dec 2026: "why is it under exceptions? isn't it need fix?").
 *
 * Only what needs HR to act: a missing arrival or departure, a break never ended, a punch that
 * makes no sense, employees' own fix requests, and fingerprint punches that matched nobody. Each
 * missing punch is fixed in a side panel on this page; the day is worked out again at once, so the
 * row disappears as soon as the fix is saved.
 *
 * Late arrivals, early departures, overtime and absences are not a to-do: they are marks on the
 * day, listed under "Marks" with their own filters, and in the reports.
 */

const SIZE = 10;
const FILTERS = ['fromDate', 'toDate', 'employmentId'] as const;

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

export interface Unmatched {
  readonly id: string;
  readonly number: string;
  readonly nameOnDevice?: string;
  readonly punches: number;
}

export interface ToFixList {
  readonly part: 'fix' | 'marks';
  readonly filters: Readonly<Record<string, string>>;
  readonly items: readonly AttendanceExceptionView[] | undefined;
  readonly position: PagePosition | undefined;
  readonly requests: readonly CorrectionView[];
  readonly requestsTotal: number;
  readonly unmatched: readonly Unmatched[];
  readonly marks: ExceptionsList | undefined;
}

const marksOnly = async (parameter: Parameter): Promise<ToFixList> => ({
  part: 'marks',
  filters: {},
  items: [],
  position: undefined,
  requests: [],
  requestsTotal: 0,
  unmatched: [],
  marks: await loadExceptionsList(parameter),
});

export const loadToFix = async (
  parameter: Parameter,
  profile: SessionProfile | undefined,
): Promise<ToFixList> => {
  if (parameter('part') === 'marks') return marksOnly(parameter);
  const part = 'fix';
  const filters = filtersFrom(parameter, FILTERS);
  const page = pageNumberOf(parameter('page'));
  const query = new URLSearchParams({
    ...filters,
    state: 'open',
    kind: FIX_KINDS.join(','),
    page: String(page),
    size: String(SIZE),
  });
  const [found, requests, fingerprint] = await Promise.all([
    apiRead<Paged<AttendanceExceptionView>>(`/attendance/exceptions?${query.toString()}`),
    apiRead<Paged<CorrectionView>>('/attendance/corrections?state=requested&page=1&size=5'),
    holds(profile, 'attendance.policy.manage')
      ? apiRead<{ readonly unmatched: readonly Unmatched[] }>('/attendance/fingerprint')
      : Promise.resolve(undefined),
  ]);
  return {
    part,
    filters,
    items: found?.items,
    position: found === undefined ? undefined : positionOf(page, SIZE, found.total),
    ...alsoOf(requests, fingerprint),
    marks: undefined,
  };
};

const alsoOf = (
  requests: Paged<CorrectionView> | undefined,
  fingerprint: { readonly unmatched: readonly Unmatched[] } | undefined,
): Pick<ToFixList, 'requests' | 'requestsTotal' | 'unmatched'> => ({
  requests: requests?.items ?? [],
  requestsTotal: requests?.total ?? 0,
  unmatched: (fingerprint?.unmatched ?? []).filter((row) => row.punches > 0),
});

const PartSwitch = ({
  t,
  language,
  current,
}: AttendanceProps & { readonly language: Language; readonly current: 'fix' | 'marks' }) => (
  <nav className="flex gap-2" aria-label={t('admin.toFix.parts')}>
    {(['fix', 'marks'] as const).map((part) => (
      <a
        key={part}
        href={viewHref('exceptions', language, part === 'marks' ? { part } : {}, 1)}
        aria-current={part === current ? 'page' : undefined}
        className={`rounded-lg px-4 py-2 text-sm font-semibold ${
          part === current ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent'
        }`}
      >
        {t(`admin.toFix.part.${part}`)}
      </a>
    ))}
  </nav>
);

const FixRow = ({
  t,
  language,
  item,
  job,
  canFix,
  back,
}: AttendanceProps & {
  readonly language: Language;
  readonly item: AttendanceExceptionView;
  readonly job: JobPerson | undefined;
  readonly canFix: boolean;
  readonly back: string;
}): ReactNode => (
  <tr className="border-t border-border align-middle">
    <td className="px-3 py-3">
      <PersonCell job={job} employmentId={item.employmentId} />
    </td>
    <td className="px-3 py-3 whitespace-nowrap">
      <bdi>{item.attendanceDate}</bdi>
    </td>
    <td className="px-3 py-3">
      <Pill tone="red" icon="alert">
        {sentence(t, item)}
      </Pill>
    </td>
    <td className="px-3 py-3 text-end">
      {canFix ? (
        <FixPanel
          t={t}
          language={language}
          item={item}
          who={job?.name ?? job?.number ?? ''}
          back={back}
        />
      ) : (
        <RowButton
          href={dayHref(item.employmentId, item.attendanceDate, language)}
          label={t('admin.attendanceList.review')}
          strong
        />
      )}
    </td>
  </tr>
);

const FixTable = ({
  t,
  language,
  jobs,
  list,
  canFix,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: ToFixList;
  readonly canFix: boolean;
}): ReactNode => {
  const back = viewHref('exceptions', language, list.filters, 1);
  return (
    <ListPanel
      t={t}
      language={language}
      position={list.position}
      href={(page) => viewHref('exceptions', language, list.filters, page)}
      empty={
        list.items === undefined
          ? t('admin.attendanceOverview.listUnavailable')
          : list.items.length === 0
            ? t('admin.toFix.nothing')
            : undefined
      }
    >
      <table className="w-full min-w-[44rem] border-collapse text-sm">
        <Head
          labels={[
            t('admin.attendanceList.column.employee'),
            t('admin.attendanceList.column.date'),
            t('admin.toFix.whatsWrong'),
            '',
          ]}
        />
        <tbody>
          {(list.items ?? []).map((item) => (
            <FixRow
              key={item.exceptionId}
              {...{ t, language, item, canFix, back }}
              job={jobs.get(item.employmentId)}
            />
          ))}
        </tbody>
      </table>
    </ListPanel>
  );
};

export const ToFixView = ({
  t,
  language,
  jobs,
  list,
  canFix,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: ToFixList;
  readonly canFix: boolean;
}): ReactNode => (
  <>
    <PartSwitch t={t} language={language} current={list.part} />
    {list.part === 'marks' && list.marks !== undefined ? (
      <>
        <p className="text-sm text-muted-foreground">{t('admin.toFix.marksLead')}</p>
        <ExceptionsView t={t} language={language} jobs={jobs} list={list.marks} />
      </>
    ) : (
      <>
        <FilterRow t={t} view="exceptions" language={language}>
          <DateRange t={t} from={list.filters['fromDate']} to={list.filters['toDate']} />
          <Choose
            t={t}
            name="employmentId"
            label={t('admin.attendanceList.employee')}
            value={list.filters['employmentId']}
            icon="users"
            options={personOptions(jobs)}
          />
        </FilterRow>
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <FixTable {...{ t, language, jobs, list, canFix }} />
          <AlsoToFix {...{ t, language, jobs, list }} />
        </div>
      </>
    )}
  </>
);
