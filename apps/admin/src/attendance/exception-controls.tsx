import type { ReactNode } from 'react';

import type { JobPerson } from '../shell/choices';
import {
  ListControls,
  apiQueryOf,
  listLabelsOf,
  listQueryOf,
  type ListQuery,
} from '../shell/list-controls';

import type { Language, Translate } from './locale';

/**
 * The exception list's controls (owner test 10 Dec 2026: "only 50 of 116, no next page, no filter,
 * no 100 a page, no sort"): page through all of them, 25, 50 or 100 a page, newest, oldest or most
 * serious first, and only one kind or one person.
 */

const ORDERS = ['newest', 'oldest', 'severity'] as const;

/** Kinds that need HR to act (Attendance > To fix); the rest are marks on the day. */
export const FIX_KINDS = [
  'missing_clock_out',
  'missing_clock_in',
  'missing_break_end',
  'invalid_punch',
] as const;

export const KINDS = [
  'missing_clock_in',
  'missing_clock_out',
  'late_arrival',
  'early_departure',
  'absence_pending_explanation',
  'absent_unexplained',
  'unscheduled_attendance',
  'rest_day_work',
  'holiday_work',
  'duplicate_punch',
  'invalid_punch',
  'clock_skew',
  'overtime_candidate',
  'undertime',
  'late_event_after_approval',
  'missing_break_end',
  'daily_limit_exceeded',
  'weekly_limit_exceeded',
  'worked_on_leave',
] as const;

/** The list's query on the Exceptions view; other views have no list. */
export const exceptionListOf = (
  view: string,
  parameters: Readonly<Record<string, string | string[] | undefined>>,
): ListQuery | undefined => (view === 'exceptions' ? exceptionQueryOf(parameters) : undefined);

export const exceptionQueryOf = (
  parameters: Readonly<Record<string, string | string[] | undefined>>,
): ListQuery => listQueryOf(parameters, { orders: [...ORDERS], filters: ['kind', 'employmentId'] });

/** The API query for the list, or undefined (the first page) when the view has no list. */
export const exceptionApiQuery = (query: ListQuery | undefined): string | undefined =>
  query === undefined ? undefined : apiQueryOf(query);

export const ExceptionControls = ({
  t,
  list,
  language,
  query,
  total,
  jobs,
}: {
  readonly t: Translate;
  readonly list: Translate;
  readonly language: Language;
  readonly query: ListQuery;
  readonly total: number;
  readonly jobs: ReadonlyMap<string, JobPerson>;
}): ReactNode => (
  <ListControls
    path="/attendance"
    keep={{ view: 'exceptions', lang: language }}
    query={query}
    total={total}
    orders={ORDERS.map((order) => ({ value: order, label: list(`admin.list.order.${order}`) }))}
    filters={[
      {
        name: 'kind',
        label: t('attendance.label.exceptions'),
        allLabel: list('admin.list.allKinds'),
        options: KINDS.map((kind) => ({ value: kind, label: t(`attendance.exception.${kind}`) })),
      },
      {
        name: 'employmentId',
        label: list('admin.list.person'),
        allLabel: list('admin.list.everyone'),
        options: [...jobs.entries()]
          .filter(([, job]) => !job.ended)
          .map(([id, job]) => ({
            value: id,
            label: job.name === undefined ? job.number : `${job.name} (${job.number})`,
          })),
      },
    ]}
    labels={listLabelsOf(list)}
  />
);
