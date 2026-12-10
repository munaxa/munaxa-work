import type { ReactNode } from 'react';
import type { LeaveDashboardView } from '@work/leave/contracts';

import { TileLink, type TileSpec } from '../attendance/overview-tiles';
import { apiRead } from '../shell/api-request';
import { FlashBanner } from '../shell/form-kit';
import type { Flash } from '../shell/form-result';
import { PageHeading } from '../shell/page-parts';
import { holds, type SessionProfile } from '../shell/session-profile';

import { leaveTranslator, type Language } from './locale';

/**
 * The one Leave section every Leave page shares (owner, 10 Dec 2026: "all buttons like leave
 * waiting hr, requests, balances, leave types… should follow the design"): the heading, one row of
 * tabs, and five tiles that each open the requests behind them ("make the 5 cards clickable to show
 * who awaiting or away").
 *
 * Every figure is the server's: the dashboard's own counts, and the totals of the request list with
 * the filter the tile opens, so a tile and the list it opens can never disagree.
 */

type Translate = (key: string) => string;

export const LEAVE_TABS = [
  'requests',
  'balances',
  'waiting',
  'types',
  'policies',
  'setup',
] as const;
export type LeaveTab = (typeof LEAVE_TABS)[number];

const TAB_PATH: Readonly<Record<LeaveTab, string>> = {
  requests: '/leave?',
  balances: '/leave/balances?',
  waiting: '/leave?view=waiting&',
  types: '/leave?view=types&',
  policies: '/leave?view=policies&',
  setup: '/leave/setup?',
};

export const leaveTabHref = (tab: LeaveTab, language: Language): string =>
  `${TAB_PATH[tab]}lang=${language}`;

/** The requests list with these filters, as an address. */
export const requestsHref = (
  language: Language,
  filters: Readonly<Record<string, string>>,
  page = 1,
): string =>
  `/leave?${new URLSearchParams({
    ...filters,
    ...(page > 1 ? { page: String(page) } : {}),
    lang: language,
  }).toString()}`;

const SETUP_RIGHTS = ['leave.policy.manage', 'leave.policy.publish', 'leave.entitlement.manage'];

/** The tabs this reader has a use for: Leave setup only for those who may change it. */
const tabsFor = (profile: SessionProfile | undefined): readonly LeaveTab[] =>
  LEAVE_TABS.filter(
    (tab) => tab !== 'setup' || SETUP_RIGHTS.some((right) => holds(profile, right)),
  );

const BUTTON = 'rounded-full px-5 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors';
const ON = 'bg-primary text-primary-foreground shadow-sm';
const OFF = 'work-tone-rose text-[var(--work-ink)] hover:brightness-95';

export const LeaveTabs = ({
  t,
  language,
  current,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly current: LeaveTab;
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <nav aria-label={t('admin.leaveFrame.tabs')}>
    <ul className="flex flex-wrap gap-2">
      {tabsFor(profile).map((tab) => (
        <li key={tab}>
          <a
            href={leaveTabHref(tab, language)}
            aria-current={tab === current ? 'page' : undefined}
            className={`${BUTTON} inline-flex ${tab === current ? ON : OFF}`}
          >
            {t(`admin.leaveFrame.tab.${tab}`)}
          </a>
        </li>
      ))}
    </ul>
  </nav>
);

export interface LeaveTileCounts {
  readonly dashboard: LeaveDashboardView | undefined;
  readonly approved: number | undefined;
  readonly rejected: number | undefined;
  /** The day the counts are for. */
  readonly today: string;
}

/** This month, the period the Requests list opens on (the owner's mockup). */
export const monthOf = (today: string): { readonly fromDate: string; readonly toDate: string } => {
  const [year, month] = today.split('-').map(Number);
  const last = new Date(Date.UTC(year ?? 1970, month ?? 1, 0)).getUTCDate();
  const prefix = today.slice(0, 7);
  return { fromDate: `${prefix}-01`, toDate: `${prefix}-${String(last).padStart(2, '0')}` };
};

const totalOf = async (filters: Readonly<Record<string, string>>): Promise<number | undefined> =>
  (
    await apiRead<{ readonly total: number }>(
      `/leave/requests?${new URLSearchParams({ ...filters, page: '1', size: '1' }).toString()}`,
    )
  )?.total;

export const loadLeaveTiles = async (today: string): Promise<LeaveTileCounts> => {
  const month = monthOf(today);
  const [dashboard, approved, rejected] = await Promise.all([
    apiRead<LeaveDashboardView>('/leave/dashboard'),
    totalOf({ state: 'approved', ...month }),
    totalOf({ state: 'rejected', ...month }),
  ]);
  return { dashboard, approved, rejected, today };
};

/** The five tiles and the list each one opens. */
const tileSpecs = (
  t: Translate,
  language: Language,
  counts: LeaveTileCounts,
  today: string,
): readonly (TileSpec & { readonly href: string })[] => {
  const label = (key: string): string => t(`admin.leaveFrame.tile.${key}`);
  const month = monthOf(today);
  const shown = (value: number | undefined): number | string => value ?? '—';
  return [
    {
      key: 'awaiting',
      icon: 'hourglass',
      tone: 'amber',
      label: label('awaiting'),
      value: shown(counts.dashboard?.pendingApprovals),
      href: requestsHref(language, { state: 'pending_approval' }),
    },
    {
      key: 'away',
      icon: 'calendarX',
      tone: 'lavender',
      label: label('away'),
      value: shown(counts.dashboard?.onLeaveToday),
      href: requestsHref(language, { state: 'approved', fromDate: today, toDate: today }),
    },
    {
      key: 'approved',
      icon: 'circleCheck',
      tone: 'green',
      label: label('approved'),
      value: shown(counts.approved),
      href: requestsHref(language, { state: 'approved', ...month }),
    },
    {
      key: 'rejected',
      icon: 'close',
      tone: 'red',
      label: label('rejected'),
      value: shown(counts.rejected),
      href: requestsHref(language, { state: 'rejected', ...month }),
    },
    {
      key: 'policies',
      icon: 'clipboardCheck',
      tone: 'sky',
      label: label('policies'),
      value: shown(counts.dashboard?.publishedPolicies),
      href: leaveTabHref('policies', language),
    },
  ];
};

export const LeaveTiles = ({
  t,
  language,
  counts,
  today,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly counts: LeaveTileCounts;
  readonly today: string;
}): ReactNode => (
  <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
    {tileSpecs(t, language, counts, today).map((spec) => (
      <li key={spec.key}>
        <TileLink spec={spec} href={spec.href} open={false} />
      </li>
    ))}
  </ul>
);

/** The heading, the tabs, the last form's result and the tiles, at the top of every Leave page. */
export const LeaveTop = ({
  language,
  current,
  profile,
  flash,
  counts,
  today,
  actions,
  bare = false,
}: {
  /** Only the heading: for the company doctor, who sees nothing of Leave but their own step. */
  readonly bare?: boolean;
  readonly language: Language;
  readonly current: LeaveTab;
  readonly profile: SessionProfile | undefined;
  readonly flash: Flash | undefined;
  readonly counts: LeaveTileCounts;
  readonly today: string;
  readonly actions?: ReactNode;
}): ReactNode => {
  const t = leaveTranslator(language);
  return (
    <>
      <PageHeading
        icon="calendarClock"
        title={t('leave.label.leave')}
        lead={t('admin.leaveFrame.lead')}
        {...(actions === undefined ? {} : { actions })}
      />
      {bare ? null : <LeaveTabs t={t} language={language} current={current} profile={profile} />}
      <FlashBanner flash={flash} language={language} />
      {bare ? null : <LeaveTiles t={t} language={language} counts={counts} today={today} />}
    </>
  );
};

/** The page around every Leave tab: wide, in the reader's language and direction. */
export const LeaveShell = ({
  language,
  children,
}: {
  readonly language: Language;
  readonly children: ReactNode;
}): ReactNode => (
  <div
    dir={language === 'ar' ? 'rtl' : 'ltr'}
    lang={language}
    className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
  >
    {children}
  </div>
);
