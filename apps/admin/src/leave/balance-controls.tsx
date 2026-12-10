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
 * The balances list's controls (owner test 10 Dec 2026: "50 of 54 with no next page"): page through
 * every balance, 25, 50 or 100 a page, and only one leave type or one person.
 */

export const balanceQueryOf = (
  parameters: Readonly<Record<string, string | string[] | undefined>>,
): ListQuery => listQueryOf(parameters, { filters: ['leaveTypeId', 'employmentId'] });

export const balanceApiQuery = apiQueryOf;

export const BalanceControls = ({
  t,
  language,
  query,
  total,
  types,
  jobs,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly query: ListQuery;
  readonly total: number;
  readonly types: ReadonlyMap<string, string>;
  readonly jobs: ReadonlyMap<string, JobPerson> | undefined;
}): ReactNode => (
  <ListControls
    path="/leave/balances"
    keep={{ lang: language }}
    query={query}
    total={total}
    filters={[
      {
        name: 'leaveTypeId',
        label: t('leave.label.leaveType'),
        allLabel: t('admin.list.allTypes'),
        options: [...types.entries()].map(([value, label]) => ({ value, label })),
      },
      {
        name: 'employmentId',
        label: t('admin.list.person'),
        allLabel: t('admin.list.everyone'),
        options: [...(jobs ?? new Map<string, JobPerson>()).entries()]
          .filter(([, job]) => !job.ended)
          .map(([value, job]) => ({
            value,
            label: job.name === undefined ? job.number : `${job.name} (${job.number})`,
          })),
      },
    ]}
    labels={listLabelsOf(t)}
  />
);
