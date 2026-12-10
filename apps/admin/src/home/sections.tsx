import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { AttendanceDashboardView } from '@work/attendance/contracts';
import type { PayrollDashboardView } from '@work/payroll/contracts';
import type { PendingApprovalView } from '@work/workflow/contracts';

import { apiRead } from '../shell/api-request';
import { UiIcon } from '../shell/ui-icons';
import { navIcon } from '../shell/nav-icons';
import { holds, type SessionProfile } from '../shell/session-profile';
import type { Translate } from '../shell/locale';

/**
 * The admin home: what needs the reader today, before the list of screens.
 *
 * Laid out on 2 Dec 2026 after the owner's reference dashboard ("make Munaxa Work like this template
 * and movement"): a one-line summary under the greeting, a "today at work" card with a ring and a
 * bar that draw themselves in, a payroll card, the decisions waiting, and the screens as tiles. The
 * look is Munaxa's own (the Work palette and the platform's components); nothing of the reference is
 * copied but the idea of the layout and its movement, and every movement stops for a reader who asked
 * their system for less.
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
    { readonly items: readonly PendingApprovalView[]; readonly total: number } | undefined;
  readonly attendance: AttendanceDashboardView | undefined;
  readonly payroll: PayrollDashboardView | undefined;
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
  const [pending, attendance, payroll] = await Promise.all([
    holds(profile, 'workflow.approval.read-own')
      ? apiRead<Page<PendingApprovalView>>(
          `/workflow/approvals/pending?page=1&size=${String(DECISIONS_SHOWN)}`,
        )
      : Promise.resolve(undefined),
    holds(profile, 'attendance.read')
      ? apiRead<AttendanceDashboardView>(`/attendance/dashboard?onDate=${onDate}`)
      : Promise.resolve(undefined),
    holds(profile, 'payroll.read')
      ? apiRead<PayrollDashboardView>('/payroll/dashboard')
      : Promise.resolve(undefined),
  ]);
  return {
    pending: pending === undefined ? undefined : { items: pending.items, total: pending.total },
    attendance,
    payroll,
  };
};

/** A catalogue entry when there is one, else the value as published. */
const labelOr = (t: Translate, key: string, fallback: string): string => {
  const value = t(key);
  return value === key ? fallback : value;
};

export const fill = (template: string, values: Readonly<Record<string, number>>): string =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    template,
  );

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
        ? 'inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90'
        : 'inline-flex h-10 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground shadow-xs hover:bg-accent'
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
    { key: 'addEmployee', href: '/people/hire', permission: 'people.person.manage' },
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

/**
 * The day in one sentence under the greeting, as the reference puts it ("11 people on the floor
 * right now · …"). Built only from what was read: a figure that was not answered is left out of the
 * sentence rather than said as zero.
 */
export const Summary = ({
  t,
  data,
}: {
  readonly t: Translate;
  readonly data: HomeData;
}): ReactNode => {
  const parts: string[] = [];
  if (data.attendance !== undefined) {
    parts.push(
      fill(t('admin.home.summary.present'), {
        present: data.attendance.present,
        expected: data.attendance.expected,
      }),
    );
    if (data.attendance.late > 0)
      parts.push(fill(t('admin.home.summary.late'), { late: data.attendance.late }));
  }
  if (data.pending !== undefined && data.pending.total > 0)
    parts.push(fill(t('admin.home.summary.waiting'), { waiting: data.pending.total }));
  if (parts.length === 0) return null;
  return <p className="text-sm text-muted-foreground">{parts.join(' · ')}</p>;
};

/** Which menu icon stands for a kind of request, so the list reads at a glance. */
const subjectIcon = (subjectType: string): string => {
  const module = subjectType.split('.')[0] ?? '';
  const known: Readonly<Record<string, string>> = {
    leave: 'leave',
    letter: 'letters',
    letters: 'letters',
    recruitment: 'recruitment',
    compensation: 'compensation',
    payroll: 'payroll',
    employment: 'employment',
    people: 'people',
    document: 'documents',
    documents: 'documents',
    assets: 'assets',
    attendance: 'attendance',
  };
  return known[module] ?? 'approvals';
};

/** One request waiting for the reader: what it is, since when, and the way to it. */
const DecisionRow = ({
  t,
  language,
  step,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly step: PendingApprovalView;
}): ReactNode => (
  <li className="border-t border-border first:border-t-0">
    <a
      href={`/approvals/${step.instanceId}?lang=${language}`}
      className="group -mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-muted/60"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
        >
          {navIcon(subjectIcon(step.subjectType))}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">
            {labelOr(t, `admin.home.subject.${step.subjectType}`, step.definitionCode)}
          </span>
          <span className="text-sm text-muted-foreground">
            <bdi>{step.startedOn.slice(0, 10)}</bdi>
          </span>
        </span>
      </span>
      <span className="inline-flex shrink-0 items-center rounded-lg border border-border px-3 py-1 text-sm font-semibold text-primary transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
        {t('admin.home.review')}
      </span>
    </a>
  </li>
);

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
    <Card className="work-panel flex flex-col gap-2 rounded-2xl p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-3 font-display text-lg font-bold">
          <span aria-hidden="true" className="text-primary">
            <UiIcon name="clipboardCheck" size={26} />
          </span>
          {t('admin.home.decisions')}
          {pending.total > 0 ? (
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground">
              {pending.total}
            </span>
          ) : null}
        </h2>
        <a
          href={`/approvals?lang=${language}`}
          className="shrink-0 whitespace-nowrap text-sm font-medium text-primary"
        >
          {t('admin.home.allApprovals')}
        </a>
      </div>
      {pending.items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <span
            aria-hidden="true"
            className="work-empty-mark inline-flex size-16 items-center justify-center rounded-2xl"
          >
            <UiIcon name="clipboardCheck" size={32} />
          </span>
          <p className="font-medium">{t('admin.home.noDecisions')}</p>
        </div>
      ) : (
        <ul className="work-stagger flex flex-col">
          {pending.items.map((step) => (
            <DecisionRow key={step.stepId} t={t} language={language} step={step} />
          ))}
        </ul>
      )}
    </Card>
  );
};
