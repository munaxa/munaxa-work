import type { ReactNode } from 'react';
import type { LeaveDashboardView } from '@work/leave/contracts';

import { apiRead } from '../shell/api-request';
import { FlashBanner } from '../shell/form-kit';
import type { Flash } from '../shell/form-result';
import { PageHeading } from '../shell/page-parts';
import { holds, type SessionProfile } from '../shell/session-profile';
import { StatBoard } from '../shell/stat-board';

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

/**
 * The daily tabs on the Leave page; types, policies and leave setup are Settings › Leave (owner,
 * 13 Dec 2026: "Leave types, policies and leave setup should be under company setting").
 */
const DAILY_TABS: readonly LeaveTab[] = ['requests', 'balances', 'waiting'];
const SETTINGS_TABS: readonly LeaveTab[] = ['types', 'policies', 'setup'];

export const isSettingsTab = (tab: LeaveTab): boolean => SETTINGS_TABS.includes(tab);

const TAB_PATH: Readonly<Record<LeaveTab, string>> = {
  requests: '/leave?',
  balances: '/leave/balances?',
  waiting: '/leave?view=waiting&',
  types: '/leave/setup?',
  policies: '/leave/setup?',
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

/** Whether the reader may change leave settings (HR admin and the org admin, 6 Dec 2026). */
export const mayChangeLeaveSettings = (profile: SessionProfile | undefined): boolean =>
  SETUP_RIGHTS.some((right) => holds(profile, right));

/** The tabs this reader has a use for, in the part of Leave they are in. */
const tabsFor = (current: LeaveTab): readonly LeaveTab[] =>
  // Settings › Leave is one page now (owner, 20 Dec 2026): no Leave types / Policies tabs.
  isSettingsTab(current) ? [] : DAILY_TABS;

const BUTTON = 'rounded-full px-5 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors';
const ON = 'bg-primary text-primary-foreground shadow-sm';
const OFF = 'work-tone-rose text-[var(--work-ink)] hover:brightness-95';

export const LeaveTabs = ({
  t,
  language,
  current,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly current: LeaveTab;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const tabs = tabsFor(current);
  return tabs.length === 0 ? null : (
    <nav aria-label={t('admin.leaveFrame.tabs')} data-page-tabs="">
      <ul className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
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
};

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

/**
 * One big card for what waits on a decision and four rectangles (owner, 13 Dec 2026: approved
 * design), each opening the requests behind it.
 */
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
}): ReactNode => {
  const label = (key: string): string => t(`admin.leaveFrame.tile.${key}`);
  const month = monthOf(today);
  const waiting = requestsHref(language, { state: 'pending_approval' });
  return (
    <StatBoard
      lead={{
        key: 'awaiting',
        label: label('awaiting'),
        value: counts.dashboard?.pendingApprovals,
        href: waiting,
        action: { label: t('admin.leaveFrame.reviewNow'), href: waiting },
      }}
      figures={[
        {
          key: 'away',
          label: label('away'),
          value: counts.dashboard?.onLeaveToday,
          href: requestsHref(language, { state: 'approved', fromDate: today, toDate: today }),
        },
        {
          key: 'approved',
          label: label('approved'),
          value: counts.approved,
          href: requestsHref(language, { state: 'approved', ...month }),
        },
        {
          key: 'rejected',
          label: label('rejected'),
          value: counts.rejected,
          href: requestsHref(language, { state: 'rejected', ...month }),
        },
        {
          key: 'policies',
          label: label('policies'),
          value: counts.dashboard?.publishedPolicies,
          href: leaveTabHref('policies', language),
        },
      ]}
    />
  );
};

/** The shortcut from the Leave page to Settings › Leave (owner, 13 Dec 2026). */
const SettingsShortcut = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <a
    href={leaveTabHref('types', language)}
    className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-muted"
  >
    <span aria-hidden="true">⚙</span> {t('admin.leaveFrame.settings')}
  </a>
);

/** Leave's own heading, or Settings › Leave's. */
const headingOf = (
  t: Translate,
  settings: boolean,
): { readonly icon: 'layers' | 'calendarClock'; readonly title: string; readonly lead: string } =>
  settings
    ? {
        icon: 'layers',
        title: t('admin.leaveFrame.settingsTitle'),
        lead: t('admin.leaveFrame.settingsLead'),
      }
    : { icon: 'calendarClock', title: t('leave.label.leave'), lead: t('admin.leaveFrame.lead') };

/** The heading's buttons: the shortcut to Settings › Leave and the page's own. */
const topButtons = ({
  t,
  language,
  actions,
  shortcut,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly actions: ReactNode;
  readonly shortcut: boolean;
}): ReactNode =>
  !shortcut && actions === undefined ? undefined : (
    <span className="flex flex-wrap gap-2">
      {shortcut ? <SettingsShortcut t={t} language={language} /> : null}
      {actions}
    </span>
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
  const settings = isSettingsTab(current);
  const buttons = topButtons({
    t,
    language,
    actions,
    shortcut: !settings && !bare && mayChangeLeaveSettings(profile),
  });
  return (
    <>
      <PageHeading
        {...headingOf(t, settings)}
        {...(buttons === undefined ? {} : { actions: buttons })}
      />
      {bare ? null : <LeaveTabs t={t} language={language} current={current} profile={profile} />}
      <FlashBanner flash={flash} language={language} />
      {bare || settings ? null : (
        <LeaveTiles t={t} language={language} counts={counts} today={today} />
      )}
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
