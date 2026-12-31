import type { ReactNode } from 'react';

import { Icon, type IconName } from './icons';
import type { SearchEntry } from './search-box';
import type { Language, Translate } from './locale';
import { tabHref, type Tab } from './portal-tabs';
import { organisationSwitchHref } from './session';
import { BASE_PATH } from './base-path';

/**
 * Which menu entry a page is: one of the pages, or one of the entries under Requests or Pay
 * (redesign, owner mockups 10 Dec 2026).
 */
export type NavKey =
  | 'home'
  | 'requests'
  | 'requests.new'
  | 'attendance'
  | 'attendance.requests'
  | 'balances'
  | 'claims'
  | 'pay'
  | 'announcements'
  | 'profile'
  | 'team';

interface Entry {
  readonly key: NavKey | `${string}#${string}`;
  readonly label: string;
  readonly href: string;
}

interface Item {
  readonly key: NavKey;
  readonly icon: IconName;
  readonly label: string;
  readonly href: string;
  readonly children?: readonly Entry[];
  readonly dot?: boolean;
}

/** The entries under Requests: the reader's requests and the three ways to ask. */
const requestEntries = (t: Translate, language: Language): readonly Entry[] => [
  { key: 'requests', label: t('portal.quick.requests'), href: tabHref('requests', language) },
  {
    key: 'requests.new',
    label: t('portal.quick.request'),
    href: tabHref('requests', language, '/new'),
  },
  {
    key: 'claims#overtime',
    label: t('portal.quick.overtime'),
    href: `${tabHref('claims', language)}#overtime`,
  },
  {
    key: 'claims#reimbursement',
    label: t('portal.quick.reimbursement'),
    href: `${tabHref('claims', language)}#reimbursement`,
  },
];

const attendanceEntries = (t: Translate, language: Language): readonly Entry[] => [
  { key: 'attendance', label: t('portal.quick.clockIns'), href: tabHref('attendance', language) },
  {
    key: 'attendance.requests',
    label: t('ui.attendance.requestsTitle'),
    href: tabHref('attendance', language, '/requests'),
  },
];

/** A page with no entries under it. */
const page = (key: Tab, icon: IconName, label: string, language: Language): Item => ({
  key,
  icon,
  label,
  href: tabHref(key, language),
});

const itemsFor = (
  t: Translate,
  language: Language,
  manager: boolean,
  unread: boolean,
): readonly Item[] => [
  page('home', 'home', t('portal.tabs.home'), language),
  {
    ...page('requests', 'requests', t('portal.tabs.requests'), language),
    children: requestEntries(t, language),
  },
  {
    ...page('attendance', 'clock', t('portal.tabs.attendance'), language),
    children: attendanceEntries(t, language),
  },
  page('balances', 'layers', t('portal.tabs.balances'), language),
  page('claims', 'zap', t('portal.tabs.claims'), language),
  {
    ...page('pay', 'wallet', t('portal.tabs.pay'), language),
    children: [{ key: 'pay', label: t('payslips.heading'), href: tabHref('pay', language) }],
  },
  { ...page('announcements', 'megaphone', t('portal.tabs.announcements'), language), dot: unread },
  page('profile', 'user', t('portal.tabs.profile'), language),
  ...(manager
    ? [
        {
          key: 'team' as const,
          icon: 'users' as const,
          label: t('portal.quick.team'),
          href: `/team/?lang=${language}`,
        },
      ]
    : []),
];

/**
 * Every menu entry as a place the top-bar search can open: each page, and each entry under a
 * group with the group's name as its hint.
 */
export const menuSearchEntries = (
  t: Translate,
  language: Language,
  manager: boolean,
): readonly SearchEntry[] => {
  const seen = new Set<string>();
  const out: SearchEntry[] = [];
  const add = (entry: SearchEntry): void => {
    const key = `${entry.href}|${entry.label}`;

    if (!seen.has(key)) {
      seen.add(key);
      out.push(entry);
    }
  };

  for (const item of itemsFor(t, language, manager, false)) {
    add({ label: item.label, href: item.href });

    for (const entry of item.children ?? []) {
      add({ label: entry.label, href: entry.href, hint: item.label });
    }
  }

  return out;
};

const groupOf = (active: NavKey): NavKey =>
  active === 'requests.new' ? 'requests' : active === 'attendance.requests' ? 'attendance' : active;

/** One menu entry: a link, or a group that opens to its own entries. */
const NavItem = ({
  item,
  active,
  unreadLabel,
}: {
  readonly item: Item;
  readonly active: NavKey;
  readonly unreadLabel: string;
}): ReactNode =>
  item.children === undefined ? (
    <a
      href={item.href}
      aria-current={groupOf(active) === item.key ? 'page' : undefined}
      className="me-rail-link"
    >
      <Icon name={item.icon} />
      <span className="flex-1">{item.label}</span>
      {item.dot === true ? <span className="me-rail-dot" aria-label={unreadLabel} /> : null}
    </a>
  ) : (
    <details open={groupOf(active) === item.key} className="group/nav">
      <summary
        className="me-rail-link cursor-pointer list-none"
        data-current={groupOf(active) === item.key ? 'true' : undefined}
      >
        <Icon name={item.icon} />
        <span className="flex-1">{item.label}</span>
        <Icon
          name="chevronDown"
          size={16}
          className="transition-transform group-open/nav:rotate-180"
        />
      </summary>
      <ul className="me-rail-sub mt-1 flex flex-col gap-0.5">
        {item.children.map((entry) => (
          <li key={entry.key}>
            <a
              href={entry.href}
              aria-current={entry.key === active ? 'page' : undefined}
              className="me-rail-sublink"
            >
              {entry.label}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );

/**
 * The dark maroon menu on the start side (owner mockups, 10 Dec 2026): the logo on a white tile,
 * one entry per page with an icon, Requests and Pay opening to their own entries, a dot beside
 * Announcements while one is unopened, and the organisation switch at the foot.
 *
 * Groups are native disclosures, so they open with the keyboard and without script; the open
 * page's group starts open.
 */
export const SideNav = ({
  active,
  t,
  language,
  manager,
  unread,
  switchOrganisation = true,
}: {
  readonly active: NavKey;
  readonly t: Translate;
  readonly language: Language;
  readonly manager: boolean;
  readonly unread: boolean;
  /** False for somebody with only one organisation (owner, 31 Dec 2026). */
  readonly switchOrganisation?: boolean;
}): ReactNode => (
  <div className="me-rail flex h-full flex-col gap-4 px-3 py-4">
    <a
      href={tabHref('home', language)}
      aria-label="Munaxa Work"
      className="mx-2 inline-flex items-center self-start rounded-xl bg-white px-3 py-2"
    >
      <img
        src={`${BASE_PATH}/branding/work/logos/horizontal-lockup.png`}
        alt=""
        width={132}
        height={27}
      />
    </a>
    <nav aria-label={t('portal.menu')} className="flex-1 overflow-y-auto">
      <ul className="flex flex-col gap-1">
        {itemsFor(t, language, manager, unread).map((item) => (
          <li key={item.key}>
            <NavItem item={item} active={active} unreadLabel={t('announcements.unread')} />
          </li>
        ))}
      </ul>
    </nav>
    {switchOrganisation ? (
      <a
        href={organisationSwitchHref(language, `${BASE_PATH}/`)}
        className="me-rail-link border-t border-white/15 pt-4"
      >
        <Icon name="switch" />
        <span>{t('portal.switchOrganisation')}</span>
      </a>
    ) : null}
  </div>
);
