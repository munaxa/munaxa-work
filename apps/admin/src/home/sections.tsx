import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { AttendanceDashboardView } from '@work/attendance/contracts';
import type { PendingApprovalView } from '@work/workflow/contracts';

import { apiRead } from '../shell/api-request';
import { holds, type SessionProfile } from '../shell/session-profile';
import type { Translate } from '../shell/locale';

/**
 * The admin home of the 2026-11-30 redesign (owner-approved, step 2 of 6): what needs the reader
 * today, before the list of screens.
 *
 * **Only reads the reader may make.** Each panel is asked for only when the person holds the
 * permission behind it, so a role without Attendance does not spend a request to be refused. A read
 * that fails is shown as missing, never as zero: an unanswered dashboard is not "nobody late".
 *
 * **Links, not controls.** Deciding an approval happens on its own page, where the whole request
 * and its history are in view; the home screen only points there.
 */

export interface HomeData {
  readonly pending:
    | { readonly items: readonly PendingApprovalView[]; readonly total: number }
    | undefined;
  readonly attendance: AttendanceDashboardView | undefined;
}

interface Page<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

const DECISIONS_SHOWN = 5;

export const loadHome = async (
  profile: SessionProfile | undefined,
  onDate: string,
): Promise<HomeData> => {
  const [pending, attendance] = await Promise.all([
    holds(profile, 'workflow.approval.read-own')
      ? apiRead<Page<PendingApprovalView>>(
          `/workflow/approvals/pending?page=1&size=${String(DECISIONS_SHOWN)}`,
        )
      : Promise.resolve(undefined),
    holds(profile, 'attendance.read')
      ? apiRead<AttendanceDashboardView>(`/attendance/dashboard?onDate=${onDate}`)
      : Promise.resolve(undefined),
  ]);
  return {
    pending: pending === undefined ? undefined : { items: pending.items, total: pending.total },
    attendance,
  };
};

/** A catalogue entry when there is one, else the value as published. */
const labelOr = (t: Translate, key: string, fallback: string): string => {
  const value = t(key);
  return value === key ? fallback : value;
};

const LinkButton = ({
  href,
  primary,
  children,
}: {
  readonly href: string;
  readonly primary?: boolean;
  readonly children: ReactNode;
}): ReactNode => (
  <a
    href={href}
    className={
      primary === true
        ? 'inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90'
        : 'inline-flex h-10 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-accent'
    }
  >
    {children}
  </a>
);

/** The few things an HR administrator starts most days with, each only for a role that can. */
export const QuickActions = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const actions = [
    { key: 'addEmployee', href: '/people/new', permission: 'people.person.manage' },
    { key: 'newJob', href: '/employment/new', permission: 'employment.employment.manage' },
    { key: 'payroll', href: '/payroll', permission: 'payroll.read' },
  ].filter((action) => holds(profile, action.permission));
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action, index) => (
        <LinkButton
          key={action.key}
          href={`${action.href}?lang=${language}`}
          primary={index === actions.length - 1}
        >
          {t(`admin.home.action.${action.key}`)}
        </LinkButton>
      ))}
    </div>
  );
};

const Figure = ({
  label,
  value,
  tone,
}: {
  readonly label: string;
  readonly value: number | undefined;
  readonly tone?: 'warning' | 'danger';
}): ReactNode => (
  <Card className="flex flex-col gap-1 rounded-2xl p-4">
    <span className="text-sm text-muted-foreground">{label}</span>
    <span
      className={[
        'font-display text-3xl font-semibold tabular-nums',
        tone === 'warning' ? 'text-warning-strong' : '',
        tone === 'danger' ? 'text-destructive-strong' : '',
      ].join(' ')}
    >
      {value === undefined ? '—' : String(value)}
    </span>
  </Card>
);

/** Today at a glance: the reader's own queue and, for Attendance readers, the day so far. */
export const TodayFigures = ({
  t,
  data,
}: {
  readonly t: Translate;
  readonly data: HomeData;
}): ReactNode => {
  if (data.pending === undefined && data.attendance === undefined) return null;
  return (
    <section aria-label={t('admin.home.today')} className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {data.pending === undefined ? null : (
        <Figure label={t('admin.home.figure.waiting')} value={data.pending.total} />
      )}
      {data.attendance === undefined ? null : (
        <>
          <Figure label={t('admin.home.figure.present')} value={data.attendance.present} />
          <Figure label={t('admin.home.figure.late')} value={data.attendance.late} tone="warning" />
          <Figure
            label={t('admin.home.figure.exceptions')}
            value={data.attendance.openExceptions}
            tone="danger"
          />
        </>
      )}
    </section>
  );
};

/** What is waiting for the reader's decision, newest work first, each opening its own page. */
export const Decisions = ({
  t,
  language,
  pending,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly pending: HomeData['pending'];
}): ReactNode => {
  if (pending === undefined) return null;
  return (
    <Card className="flex flex-col gap-2 rounded-2xl p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">{t('admin.home.decisions')}</h2>
        <a href={`/approvals?lang=${language}`} className="text-sm font-medium text-primary">
          {t('admin.home.allApprovals')}
        </a>
      </div>
      {pending.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.home.noDecisions')}</p>
      ) : (
        <ul className="flex flex-col">
          {pending.items.map((step) => (
            <li key={step.stepId} className="border-t border-border py-3 first:border-t-0">
              <a
                href={`/approvals/${step.instanceId}?lang=${language}`}
                className="flex items-center justify-between gap-3 hover:text-primary"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">
                    {labelOr(t, `admin.home.subject.${step.subjectType}`, step.definitionCode)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    <bdi>{step.startedOn.slice(0, 10)}</bdi>
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold text-primary">
                  {t('admin.home.review')}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};
