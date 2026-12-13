import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { AttendanceDashboardView } from '@work/attendance/contracts';
import type { PayrollDashboardView } from '@work/payroll/contracts';

import { GROUP } from '../approvals/board';
import type { Translate } from '../shell/locale';
import { BUTTON_OUTLINE, BUTTON_PRIMARY } from '../shell/page-tabs';
import { holds, type SessionProfile } from '../shell/session-profile';
import { StatBoard, type StatFigure } from '../shell/stat-board';

import type { Away, HomeMore } from './home-more';
import { CardHeading } from './today';
import type { Waiting } from './waiting';

/**
 * Home (redesigned, owner 13 Dec 2026): no banner. A greeting with three buttons; today in numbers
 * (one big card for what waits on the reader, four figures); then what needs the reader; then the
 * week ahead and the company at a glance; quick actions last. Each part shows only for a reader
 * whose permissions let it be read.
 */

export const shortDate = (value: string): string => {
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day ?? ''}/${month ?? ''}/${year ?? ''}`;
};

/** Morning, afternoon or evening in Amman, where the company's day is kept. */
export const partOfDay = (now: Date): 'morning' | 'afternoon' | 'evening' => {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Amman' })
      .format(now)
      .slice(0, 2),
  );
  if (hour < 12) return 'morning';
  return hour < 18 ? 'afternoon' : 'evening';
};

export const HomeButtons = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <>
    {holds(profile, 'employment.employment.manage') ? (
      <a href={`/employment/new?lang=${language}`} className={BUTTON_OUTLINE}>
        + {t('admin.home.button.newEmployee')}
      </a>
    ) : null}
    {holds(profile, 'announcements.announcement.manage') ? (
      <a href={`/announcements/new?lang=${language}`} className={BUTTON_OUTLINE}>
        {t('admin.home.button.announcement')}
      </a>
    ) : null}
    <a href={`/approvals?lang=${language}`} className={BUTTON_PRIMARY}>
      {t('admin.home.button.approvals')}
    </a>
  </>
);

const waitingHint = (t: Translate, pending: Waiting): string | undefined => {
  if (pending.total === 0) return undefined;
  const count = (group: 'leave' | 'claims'): number =>
    pending.items.filter((item) => GROUP[item.kind] === group).length;
  const leave = count('leave');
  const claims = count('claims');
  const oldest = pending.items[0];
  return [
    t('admin.home.board.split')
      .replace('{leave}', String(leave))
      .replace('{claims}', String(claims))
      .replace('{other}', String(Math.max(0, pending.total - leave - claims))),
    ...(oldest === undefined
      ? []
      : [t('admin.home.board.oldest').replace('{date}', shortDate(oldest.date))]),
  ].join(' · ');
};

const attendanceFigures = (
  t: Translate,
  language: string,
  attendance: AttendanceDashboardView,
): StatFigure[] => {
  const { expected, present, late } = attendance;
  return [
    {
      key: 'in',
      label: t('admin.home.board.inToday'),
      value: `${String(present)} / ${String(expected)}`,
      ...(expected > 0
        ? {
            hint: t('admin.home.board.share').replace(
              '{percent}',
              String(Math.round((present / expected) * 100)),
            ),
          }
        : {}),
      href: `/attendance?lang=${language}`,
    },
    { key: 'late', label: t('admin.home.board.late'), value: late },
    {
      key: 'missed',
      label: t('admin.home.board.missed'),
      value: attendance.missedPunches,
      hint: t('admin.home.board.missedHint'),
      href: `/attendance?view=exceptions&lang=${language}`,
    },
  ];
};

const awayFigure = (t: Translate, language: string, away: Away): StatFigure => ({
  key: 'away',
  label: t('admin.home.board.onLeave'),
  value: away.today,
  ...(away.todayByType.length === 0
    ? {}
    : { hint: away.todayByType.map((one) => `${String(one.count)} ${one.type}`).join(', ') }),
  href: `/leave?lang=${language}`,
});

export const HomeFigures = ({
  t,
  language,
  pending,
  attendance,
  away,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly pending: Waiting | undefined;
  readonly attendance: AttendanceDashboardView | undefined;
  readonly away: Away | undefined;
}): ReactNode => {
  const oldest = pending?.items[0];
  const hint = pending === undefined ? undefined : waitingHint(t, pending);
  return (
    <StatBoard
      lead={{
        key: 'waiting',
        label: t('admin.home.board.waiting'),
        value: pending?.total,
        ...(hint === undefined ? {} : { hint }),
        ...(oldest === undefined
          ? {}
          : { action: { label: t('admin.home.board.reviewOldest'), href: oldest.href } }),
      }}
      figures={[
        ...(attendance === undefined ? [] : attendanceFigures(t, language, attendance)),
        ...(away === undefined ? [] : [awayFigure(t, language, away)]),
      ]}
    />
  );
};

const STEPS = ['open', 'calculate', 'approve', 'finalize', 'bank'] as const;

/** Where this month's payroll stands, from Payroll's own counts. */
export const payrollStep = (payroll: PayrollDashboardView): (typeof STEPS)[number] => {
  if (payroll.finalizedThisMonth > 0) return 'bank';
  if (payroll.runsAwaitingApproval > 0) return 'approve';
  return payroll.openPeriods > 0 ? 'calculate' : 'open';
};

const Row = ({
  label,
  value,
}: {
  readonly label: string;
  readonly value: ReactNode;
}): ReactNode => (
  <li className="flex items-center justify-between gap-3 border-t border-border py-2.5 text-[15px] first:border-t-0">
    <span>{label}</span>
    <span className="font-semibold tabular-nums">{value}</span>
  </li>
);

const StepBar = ({
  t,
  current,
}: {
  readonly t: Translate;
  readonly current: (typeof STEPS)[number];
}): ReactNode => {
  const at = STEPS.indexOf(current);
  return (
    <ol className="grid grid-cols-5 gap-1.5 text-center text-xs font-semibold">
      {STEPS.map((step, index) => (
        <li
          key={step}
          aria-current={index === at ? 'step' : undefined}
          className={`rounded-lg px-1 py-1.5 ${index < at ? 'bg-[#e7f3ea] text-[#1f6b35]' : index === at ? 'bg-[#5b1a2b] text-white' : 'bg-muted text-muted-foreground'}`}
        >
          {t(`admin.home.payrollStep.${step}`)}
        </li>
      ))}
    </ol>
  );
};

export const PayrollPanel = ({
  t,
  language,
  payroll,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly payroll: PayrollDashboardView | undefined;
}): ReactNode =>
  payroll === undefined ? null : (
    <Card className="flex flex-col gap-4 rounded-2xl p-5">
      <CardHeading
        title={t('admin.home.payroll.title')}
        action={{ href: `/payroll?lang=${language}`, label: t('admin.home.payroll.open') }}
      />
      <StepBar t={t} current={payrollStep(payroll)} />
      <ul className="flex flex-col">
        <Row label={t('admin.home.payroll.awaitingRow')} value={payroll.runsAwaitingApproval} />
        <Row label={t('admin.home.payroll.problems')} value={payroll.unresolvedExceptions} />
        <Row label={t('admin.home.payroll.stale')} value={payroll.staleRuns} />
        <Row label={t('admin.home.payroll.openPeriods')} value={payroll.openPeriods} />
      </ul>
    </Card>
  );

const datesOf = (from: string, to: string): string =>
  from === to ? shortDate(from) : `${shortDate(from)} - ${shortDate(to)}`;

const ListPanel = ({
  title,
  action,
  empty,
  rows,
}: {
  readonly title: string;
  readonly action?: { readonly href: string; readonly label: string };
  readonly empty: string;
  readonly rows: readonly {
    readonly key: string;
    readonly who: string;
    readonly what: string;
    readonly when: string;
  }[];
}): ReactNode => (
  <Card className="flex flex-col gap-3 rounded-2xl p-5">
    <CardHeading title={title} {...(action === undefined ? {} : { action })} />
    {rows.length === 0 ? (
      <p className="text-sm text-muted-foreground">{empty}</p>
    ) : (
      <ul className="flex flex-col">
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex items-center justify-between gap-3 border-t border-border py-2.5 first:border-t-0"
          >
            <span className="flex flex-col">
              <span className="text-[15px] font-medium">{row.who}</span>
              <span className="text-sm text-muted-foreground">{row.what}</span>
            </span>
            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{row.when}</span>
          </li>
        ))}
      </ul>
    )}
  </Card>
);

const AWAY_SHOWN = 5;

export const WeekPanels = ({
  t,
  language,
  more,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly more: HomeMore;
}): ReactNode => (
  <>
    {more.away === undefined ? null : (
      <ListPanel
        title={t('admin.home.away.title')}
        action={{ href: `/leave?lang=${language}`, label: t('admin.home.away.open') }}
        empty={t('admin.home.away.none')}
        rows={more.away.entries.slice(0, AWAY_SHOWN).map((entry) => ({
          key: entry.requestId,
          who: entry.who,
          what: entry.type,
          when: datesOf(entry.from, entry.to),
        }))}
      />
    )}
    {more.coming === undefined ? null : (
      <ListPanel
        title={t('admin.home.coming.title')}
        empty={t('admin.home.coming.none')}
        rows={more.coming.map((entry) => ({
          key: entry.key,
          who: entry.who,
          what: entry.what,
          when: shortDate(entry.date),
        }))}
      />
    )}
    {more.people === undefined ? null : (
      <Card className="flex flex-col gap-3 rounded-2xl p-5">
        <CardHeading
          title={t('admin.home.people.title')}
          action={{ href: `/people?lang=${language}`, label: t('admin.home.people.open') }}
        />
        <ul className="flex flex-col">
          <Row label={t('admin.home.people.employees')} value={more.people.employees} />
          <Row label={t('admin.home.people.joined')} value={more.people.joined} />
          <Row label={t('admin.home.people.leaving')} value={more.people.leaving} />
          {more.people.openPositions === undefined ? null : (
            <Row label={t('admin.home.people.open_positions')} value={more.people.openPositions} />
          )}
        </ul>
      </Card>
    )}
  </>
);

interface QuickAction {
  readonly key: string;
  readonly href: string;
  readonly permission: string;
}

const QUICK: readonly QuickAction[] = [
  { key: 'addEmployee', href: '/employment/new', permission: 'employment.employment.manage' },
  { key: 'giveLogin', href: '/access?who=employees', permission: 'identity.membership.manage' },
  { key: 'fixPunch', href: '/attendance?view=exceptions', permission: 'attendance.read' },
  { key: 'payMonth', href: '/payroll?view=periods', permission: 'payroll.manage' },
  { key: 'issueLetter', href: '/letters/issue', permission: 'letter.issue' },
  { key: 'handOver', href: '/assets?view=with', permission: 'assets.asset.read' },
  { key: 'announce', href: '/announcements/new', permission: 'announcements.announcement.manage' },
  { key: 'reports', href: '/reports', permission: 'employment.export' },
];

export const QuickActions = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const shown = QUICK.filter((action) => holds(profile, action.permission));
  if (shown.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold text-[#5b1a2b]">{t('admin.home.quick.title')}</h2>
      <div className="flex flex-wrap gap-3">
        {shown.map((action) => (
          <a
            key={action.key}
            href={`${action.href}${action.href.includes('?') ? '&' : '?'}lang=${language}`}
            className={BUTTON_OUTLINE}
          >
            {t(`admin.home.quick.${action.key}`)}
          </a>
        ))}
      </div>
    </section>
  );
};
