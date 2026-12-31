import type { ReactNode } from 'react';

import { BASE_PATH } from './base-path';
import { Icon, type IconName } from './icons';
import { directionOf, otherThan, type Language, type Translate } from './locale';
import type { SearchEntry } from './search-box';
import { organisationSwitchHref, passkeysHref } from './session';
import { SignOut } from './sign-out';

/**
 * The frame of the team website, the same as the employee website's (owner mockups, 10 Dec 2026):
 * the dark maroon menu on the start side, with My team open, and the white bar along the top.
 * The menu's other entries are the manager's own pages on the employee website.
 */

interface Entry {
  readonly label: string;
  readonly href: string;
}

interface Item extends Entry {
  readonly key: string;
  readonly icon: IconName;
  readonly children?: readonly Entry[];
}

/** A page of the employee website, in the reader's language. */
const mine = (path: string, language: Language): string => `/me${path}?lang=${language}`;

const itemsFor = (t: Translate, language: Language): readonly Item[] => [
  { key: 'home', icon: 'home', label: t('ui.menu.home'), href: mine('/', language) },
  {
    key: 'requests',
    icon: 'requests',
    label: t('ui.menu.requests'),
    href: mine('/requests', language),
    children: [
      { label: t('ui.menu.myRequests'), href: mine('/requests', language) },
      { label: t('ui.menu.requestLeave'), href: mine('/requests/new', language) },
      { label: t('ui.menu.claimOvertime'), href: `${mine('/claims', language)}#overtime` },
      { label: t('ui.menu.claimExpense'), href: `${mine('/claims', language)}#reimbursement` },
    ],
  },
  {
    key: 'attendance',
    icon: 'clock',
    label: t('ui.menu.attendance'),
    href: mine('/attendance', language),
    children: [
      { label: t('ui.menu.clockIns'), href: mine('/attendance', language) },
      { label: t('ui.menu.attendanceRequests'), href: mine('/attendance/requests', language) },
    ],
  },
  {
    key: 'balances',
    icon: 'layers',
    label: t('ui.menu.balances'),
    href: mine('/balances', language),
  },
  { key: 'claims', icon: 'zap', label: t('ui.menu.claims'), href: mine('/claims', language) },
  {
    key: 'pay',
    icon: 'wallet',
    label: t('ui.menu.pay'),
    href: mine('/pay', language),
    children: [{ label: t('ui.menu.payslips'), href: mine('/pay', language) }],
  },
  {
    key: 'announcements',
    icon: 'megaphone',
    label: t('ui.menu.announcements'),
    href: mine('/announcements', language),
  },
  { key: 'profile', icon: 'user', label: t('ui.menu.profile'), href: mine('/profile', language) },
  { key: 'team', icon: 'users', label: t('team.heading'), href: `${BASE_PATH}/?lang=${language}` },
];

/** Every menu entry as a place the top-bar search can open. */
export const menuSearchEntries = (t: Translate, language: Language): readonly SearchEntry[] =>
  itemsFor(t, language).flatMap((item) => [
    { label: item.label, href: item.href },
    ...(item.children ?? []).map((entry) => ({ ...entry, hint: item.label })),
  ]);

/** One menu entry: a link, or a group that opens to its own entries. My team is the open page. */
const NavItem = ({ item }: { readonly item: Item }): ReactNode =>
  item.children === undefined ? (
    <a
      href={item.href}
      aria-current={item.key === 'team' ? 'page' : undefined}
      className="me-rail-link"
    >
      <Icon name={item.icon} />
      <span className="flex-1">{item.label}</span>
    </a>
  ) : (
    <details className="group/nav">
      <summary className="me-rail-link cursor-pointer list-none">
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
          <li key={entry.href}>
            <a href={entry.href} className="me-rail-sublink">
              {entry.label}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );

const SideNav = ({
  t,
  language,
  switchOrganisation,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly switchOrganisation: boolean;
}): ReactNode => (
  <div className="me-rail flex h-full flex-col gap-4 px-3 py-4">
    <a
      href={mine('/', language)}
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
    <nav aria-label={t('ui.menu.label')} className="flex-1 overflow-y-auto">
      <ul className="flex flex-col gap-1">
        {itemsFor(t, language).map((item) => (
          <li key={item.key}>
            <NavItem item={item} />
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

export const initialsOf = (name: string | undefined): string =>
  (name ?? '')
    .split(/\s+/)
    .filter((part) => part !== '')
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '·';

const AccountMenu = ({
  t,
  language,
  name,
  switchOrganisation,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly name: string | undefined;
  readonly switchOrganisation: boolean;
}): ReactNode => (
  <details className="me-account relative">
    <summary
      className="flex cursor-pointer list-none items-center gap-1.5 rounded-full p-0.5 pe-2 hover:bg-muted"
      aria-label={t('ui.account')}
    >
      <span
        aria-hidden="true"
        className="me-avatar inline-flex size-10 items-center justify-center rounded-full text-sm font-bold"
      >
        {initialsOf(name)}
      </span>
      <Icon name="chevronDown" size={16} />
    </summary>
    <div className="absolute end-0 top-12 z-30 w-64 rounded-2xl border border-border bg-card p-2 text-card-foreground shadow-xl">
      {name === undefined ? null : (
        <p className="truncate border-b border-border px-3 pt-1 pb-3 font-semibold">{name}</p>
      )}
      <ul className="flex flex-col gap-0.5 pt-2 text-sm">
        <li>
          <a className="me-menu-link" href={mine('/profile', language)}>
            <Icon name="user" size={18} />
            {t('ui.menu.profile')}
          </a>
        </li>
        <li>
          <a className="me-menu-link" href={passkeysHref(language)}>
            <Icon name="shield" size={18} />
            {t('portal.passkeys')}
          </a>
        </li>
        {switchOrganisation ? (
          <li>
            <a className="me-menu-link" href={organisationSwitchHref(language, `${BASE_PATH}/`)}>
              <Icon name="switch" size={18} />
              {t('portal.switchOrganisation')}
            </a>
          </li>
        ) : null}
        <li className="mt-1 border-t border-border pt-1">
          <SignOut label={t('portal.signOut')} home={`${BASE_PATH}/`} />
        </li>
      </ul>
    </div>
  </details>
);

/** The white bar along the top: menu button on a phone, search, language, bell and account. */
const TopBar = ({
  t,
  language,
  signedIn,
  menu,
  name,
  search,
  bell,
  switchOrganisation,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly signedIn: boolean;
  readonly menu: ReactNode;
  readonly name: string | undefined;
  readonly switchOrganisation: boolean;
  readonly search: ReactNode;
  readonly bell: ReactNode;
}): ReactNode => (
  <header className="me-topbar sticky top-0 z-20 flex items-center gap-3 border-b border-border px-4 py-2.5 lg:px-6">
    {menu === null ? null : (
      <details className="me-drawer lg:hidden">
        <summary
          className="flex size-10 cursor-pointer list-none items-center justify-center rounded-xl border border-border bg-card"
          aria-label={t('ui.menu.label')}
        >
          <Icon name="menu" />
        </summary>
        <div className="me-drawer-panel fixed inset-y-0 start-0 z-40 w-72 max-w-[85vw] shadow-2xl">
          {menu}
        </div>
      </details>
    )}
    <div className="flex min-w-0 flex-1 items-center">{search}</div>
    <a
      href={`${BASE_PATH}/?lang=${otherThan(language)}`}
      lang={otherThan(language)}
      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-muted"
    >
      <Icon name="globe" />
      <span className="sr-only sm:not-sr-only">{t('portal.switchLanguage')}</span>
    </a>
    {signedIn ? bell : null}
    {signedIn ? (
      <AccountMenu t={t} language={language} name={name} switchOrganisation={switchOrganisation} />
    ) : null}
  </header>
);

/**
 * The whole frame. The menu and the bar's search, bell and account menu show only for a signed-in
 * reader whose team could be read; otherwise the page says why it cannot be shown.
 */
export const TeamFrame = ({
  t,
  language,
  signedIn,
  known,
  switchOrganisation = true,
  name,
  search,
  bell,
  children,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly signedIn: boolean;
  /** Whether the reader's team could be read, so the menu, search and bell make sense. */
  readonly known: boolean;
  /** False for somebody with only one organisation (owner, 31 Dec 2026). */
  readonly switchOrganisation?: boolean;
  readonly name: string | undefined;
  readonly search?: ReactNode;
  readonly bell?: ReactNode;
  readonly children: ReactNode;
}): ReactNode => {
  const menu = known ? (
    <SideNav t={t} language={language} switchOrganisation={switchOrganisation} />
  ) : null;

  return (
    <div
      lang={language}
      dir={directionOf(language)}
      className="me-shell min-h-screen lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]"
    >
      {menu === null ? null : (
        <aside className="me-rail hidden lg:block">
          <div className="sticky top-0 h-screen">{menu}</div>
        </aside>
      )}
      <div className="flex min-w-0 flex-col">
        <TopBar
          t={t}
          language={language}
          signedIn={signedIn}
          menu={menu}
          name={name}
          search={search}
          bell={bell}
          switchOrganisation={switchOrganisation}
        />
        <main className="mx-auto flex w-full max-w-[96rem] flex-col gap-5 p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
};
