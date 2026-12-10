import type { ReactNode } from 'react';
import type { LeaveRequestView } from '@work/leave/contracts';

import { PersonCell } from '../attendance/overview-people';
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
  type Parameter,
  type PillTone,
} from '../attendance/view-frame';
import { apiRead } from '../shell/api-request';
import type { JobPerson } from '../shell/choices';
import { positionOf, type PagePosition } from '../shell/page-numbers';

import { instant, minutes } from './exact';
import { monthOf, requestsHref } from './leave-frame';
import type { Language } from './locale';
import { ColorChip } from './palette';
import { standingHref } from './register';

/**
 * Leave > Requests (owner mockup, 10 Dec 2026): the filters, the requests ten a page with page
 * numbers, Review on what waits for a decision and View on the rest. It opens on this month, as the
 * mockup does; a tile opens it on its own filter instead.
 *
 * The mockup's free-text search is the Employee filter, which searches by name and number; the
 * request list has no text search on the server.
 */

type Translate = (key: string) => string;

const SIZE = 10;
const FILTERS = ['fromDate', 'toDate', 'state', 'leaveTypeId', 'employmentId'] as const;
const STATES = ['pending_approval', 'approved', 'rejected', 'cancelled', 'withdrawn', 'taken'];

export const STATE_PILL: Readonly<Record<string, PillTone>> = {
  pending_approval: 'amber',
  submitted: 'amber',
  approved: 'green',
  taken: 'sky',
  rejected: 'red',
  cancelled: 'muted',
  withdrawn: 'muted',
  closed: 'muted',
  draft: 'muted',
};

export interface RequestsList {
  readonly filters: Readonly<Record<string, string>>;
  readonly items: readonly LeaveRequestView[] | undefined;
  readonly position: PagePosition | undefined;
}

export const loadRequestsList = async (
  parameter: Parameter,
  today: string,
): Promise<RequestsList> => {
  const chosen = filtersFrom(parameter, FILTERS);
  // Opened bare, the list shows this month; opened from a tile or a filter, exactly that.
  const filters = Object.keys(chosen).length === 0 ? { ...monthOf(today) } : chosen;
  const page = pageNumberOf(parameter('page'));
  const query = new URLSearchParams({ ...filters, page: String(page), size: String(SIZE) });
  const found = await apiRead<{
    readonly items: readonly LeaveRequestView[];
    readonly total: number;
  }>(`/leave/requests?${query.toString()}`);
  return {
    filters,
    items: found?.items,
    position: found === undefined ? undefined : positionOf(page, SIZE, found.total),
  };
};

const RequestFilters = ({
  t,
  language,
  jobs,
  typeNames,
  filters,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly typeNames: ReadonlyMap<string, string>;
  readonly filters: Readonly<Record<string, string>>;
}): ReactNode => (
  <FilterRow t={t} view="requests" language={language} action="/leave">
    <DateRange t={t} from={filters['fromDate']} to={filters['toDate']} />
    <Choose
      t={t}
      name="state"
      label={t('leave.label.status')}
      value={filters['state']}
      icon="tag"
      options={STATES.map((value) => ({ value, label: t(`leave.state.${value}`) }))}
    />
    <Choose
      t={t}
      name="leaveTypeId"
      label={t('leave.label.leaveType')}
      value={filters['leaveTypeId']}
      icon="layers"
      options={[...typeNames.entries()].map(([value, label]) => ({ value, label }))}
    />
    <Choose
      t={t}
      name="employmentId"
      label={t('admin.attendanceList.employee')}
      value={filters['employmentId']}
      icon="users"
      options={personOptions(jobs)}
    />
  </FilterRow>
);

const period = (request: LeaveRequestView): string =>
  request.fromDate === request.toDate
    ? request.fromDate
    : `${request.fromDate} – ${request.toDate}`;

const RequestRow = ({
  t,
  language,
  request,
  jobs,
  typeNames,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly request: LeaveRequestView;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly typeNames: ReadonlyMap<string, string>;
}): ReactNode => {
  const href = `/leave/requests/${encodeURIComponent(request.leaveRequestId)}?lang=${language}`;
  const typeName = typeNames.get(request.leaveTypeId) ?? '—';
  const waiting = request.state === 'pending_approval' || request.state === 'submitted';
  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-3 py-3">
        <PersonCell job={jobs.get(request.employmentId)} employmentId={request.employmentId} />
      </td>
      <td className="px-3 py-3">
        <ColorChip label={typeName} seed={typeName} />
      </td>
      <td className="px-3 py-3 whitespace-nowrap tabular-nums">
        <bdi>{period(request)}</bdi>
      </td>
      <td className="px-3 py-3 whitespace-nowrap">{minutes(t, request.totalMinutes)}</td>
      <td className="px-3 py-3">
        <Pill tone={STATE_PILL[request.state] ?? 'muted'}>{t(`leave.state.${request.state}`)}</Pill>
      </td>
      <td className="px-3 py-3 whitespace-nowrap tabular-nums">
        <bdi>{instant(request.requestedAt, language)}</bdi>
      </td>
      <RowActions
        href={href}
        label={t(waiting ? 'admin.attendanceList.review' : 'admin.attendanceList.view')}
        strong={waiting}
        menuLabel={t('admin.attendanceList.actions')}
        links={[
          { href, label: t('admin.leaveFrame.openRequest') },
          {
            href: standingHref(request.employmentId, language, request.leaveTypeId),
            label: t('admin.leaveFrame.theirBalance'),
          },
          {
            href: requestsHref(language, { employmentId: request.employmentId }),
            label: t('admin.leaveFrame.theirRequests'),
          },
        ]}
      />
    </tr>
  );
};

const HEADINGS = [
  'admin.attendanceList.column.employee',
  'leave.label.leaveType',
  'admin.leaveFrame.period',
  'admin.leaveFrame.days',
  'leave.label.status',
  'admin.leaveFrame.requestedOn',
  'admin.attendanceList.actions',
] as const;

export const RequestsView = ({
  t,
  language,
  jobs,
  typeNames,
  list,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly typeNames: ReadonlyMap<string, string>;
  readonly list: RequestsList;
}): ReactNode => (
  <div className="flex flex-col gap-4">
    <RequestFilters {...{ t, language, jobs, typeNames }} filters={list.filters} />
    <ListPanel
      t={t}
      language={language}
      position={list.position}
      href={(page) => requestsHref(language, list.filters, page)}
      empty={
        list.items === undefined
          ? t('admin.leaveFrame.unavailable')
          : list.items.length === 0
            ? t('leave.label.noRequests')
            : undefined
      }
    >
      <table className="w-full text-sm">
        <Head labels={HEADINGS.map(t)} />
        <tbody>
          {(list.items ?? []).map((request) => (
            <RequestRow
              key={request.leaveRequestId}
              {...{ t, language, request, jobs, typeNames }}
            />
          ))}
        </tbody>
      </table>
    </ListPanel>
  </div>
);
