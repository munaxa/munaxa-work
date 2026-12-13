import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { AttendanceDashboardView } from '@work/attendance/contracts';
import type { PayrollDashboardView } from '@work/payroll/contracts';

import { apiRead } from '../shell/api-request';
import { UiIcon } from '../shell/ui-icons';
import { holds, type SessionProfile } from '../shell/session-profile';
import type { Language, Translate } from '../shell/locale';

import { loadWaiting, type Waiting } from './waiting';
import { WaitingList } from './waiting-list';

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
  /** Everything waiting for the reader: approvals, leave and claims (owner test 10 Dec 2026). */
  readonly pending: Waiting | undefined;
  readonly attendance: AttendanceDashboardView | undefined;
  readonly payroll: PayrollDashboardView | undefined;
}

const DECISIONS_SHOWN = 4;

export const loadHome = async (
  profile: SessionProfile | undefined,
  onDate: string,
  language: Language = 'en',
): Promise<HomeData> => {
  const [pending, attendance, payroll] = await Promise.all([
    loadWaiting(profile, language),
    holds(profile, 'attendance.read')
      ? apiRead<AttendanceDashboardView>(`/attendance/dashboard?onDate=${onDate}`)
      : Promise.resolve(undefined),
    holds(profile, 'payroll.read')
      ? apiRead<PayrollDashboardView>('/payroll/dashboard')
      : Promise.resolve(undefined),
  ]);
  return { pending, attendance, payroll };
};

export const fill = (template: string, values: Readonly<Record<string, number>>): string =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    template,
  );

/**
 * The day in one sentence under the greeting, as the reference puts it ("11 people on the floor
 * right now · …"). Built only from what was read: a figure that was not answered is left out of the
 * sentence rather than said as zero.
 */
export const summaryText = (t: Translate, data: HomeData): string | undefined => {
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
  return parts.length === 0 ? undefined : parts.join(' · ');
};

export const Summary = ({
  t,
  data,
}: {
  readonly t: Translate;
  readonly data: HomeData;
}): ReactNode => {
  const text = summaryText(t, data);
  return text === undefined ? null : <p className="text-sm text-muted-foreground">{text}</p>;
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
        <WaitingList t={t} items={pending.items.slice(0, DECISIONS_SHOWN)} />
      )}
    </Card>
  );
};
