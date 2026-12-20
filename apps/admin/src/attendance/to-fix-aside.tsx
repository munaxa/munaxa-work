import type { ReactNode } from 'react';

import type { JobPerson } from '../shell/choices';
import type { AttendanceProps } from './frame';
import type { Language } from './locale';
import { PersonCell } from './overview-people';
import { dayHref } from './register';
import type { ToFixList } from './to-fix-types';
import { Pill, RowButton, viewHref } from './view-frame';

interface AsideProps extends AttendanceProps {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly list: ToFixList;
}

const Requests = ({ t, language, jobs, list }: AsideProps): ReactNode => (
  <section className="work-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
    <h2 className="font-display text-lg font-bold">
      {t('admin.toFix.requests')} ({list.requestsTotal})
    </h2>
    {list.requests.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('admin.toFix.noRequests')}</p>
    ) : (
      <ul className="flex flex-col gap-2">
        {list.requests.map((request) => (
          <li key={request.correctionId} className="flex items-center justify-between gap-2">
            <PersonCell job={jobs.get(request.employmentId)} employmentId={request.employmentId} />
            <RowButton
              href={dayHref(request.employmentId, request.attendanceDate, language)}
              label={t('admin.attendanceList.review')}
              strong
            />
          </li>
        ))}
      </ul>
    )}
    <a
      href={viewHref('corrections', language, { state: 'requested' }, 1)}
      className="text-sm font-semibold text-primary"
    >
      {t('admin.toFix.allRequests')} →
    </a>
  </section>
);

const Unmatched = ({ t, language, list }: Omit<AsideProps, 'jobs'>): ReactNode => (
  <section className="work-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
    <h2 className="font-display text-lg font-bold">{t('admin.toFix.unmatched')}</h2>
    <p className="text-sm text-muted-foreground">{t('admin.toFix.unmatchedLead')}</p>
    <ul className="flex flex-col gap-2 text-sm">
      {list.unmatched.map((row) => (
        <li key={row.id} className="flex items-center justify-between gap-2">
          <span>
            <bdi className="font-mono">{row.number}</bdi>
            {row.nameOnDevice === undefined ? '' : ` · ${row.nameOnDevice}`}
          </span>
          <Pill tone="amber">
            <bdi>{row.punches}</bdi>
          </Pill>
        </li>
      ))}
    </ul>
    <a
      href={`/attendance?view=devices&lang=${language}#unmatched`}
      className="text-sm font-semibold text-primary"
    >
      {t('admin.toFix.setNumbers')} →
    </a>
  </section>
);

/** Employees' own fix requests, and fingerprint numbers that matched nobody. */
export const AlsoToFix = (props: AsideProps): ReactNode => (
  <aside className="flex flex-col gap-4">
    <Requests {...props} />
    {props.list.unmatched.length === 0 ? null : <Unmatched {...props} />}
  </aside>
);
