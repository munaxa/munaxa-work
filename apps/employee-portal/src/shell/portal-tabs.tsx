import type { ReactNode } from 'react';

import { BASE_PATH } from './base-path';
import type { Language, Translate } from './locale';

/** The pages of the employee website, in menu order (owner ask 7 Dec 2026). */
export const TABS = [
  'home',
  'requests',
  'attendance',
  'balances',
  'claims',
  'pay',
  'announcements',
  'profile',
] as const;
export type Tab = (typeof TABS)[number];

const PATHS: Readonly<Record<Tab, string>> = {
  home: '/',
  requests: '/requests',
  attendance: '/attendance',
  balances: '/balances',
  claims: '/claims',
  pay: '/pay',
  announcements: '/announcements',
  profile: '/profile',
};

/** Where a page of this website is, in the reader's language. */
export const tabHref = (tab: Tab, language: Language, sub = ''): string =>
  `${BASE_PATH}${PATHS[tab]}${sub}?lang=${language}`;

/**
 * The menu: one link per page, the open one marked for sight and for screen readers. It scrolls
 * sideways on a phone rather than wrapping, so it stays one line under the header. A manager also
 * gets a link to the team website.
 */
export const PortalTabs = ({
  active,
  t,
  language,
  manager,
}: {
  readonly active: Tab;
  readonly t: Translate;
  readonly language: Language;
  readonly manager: boolean;
}): ReactNode => (
  <nav aria-label={t('portal.menu')} className="-mx-1 overflow-x-auto">
    <ul className="flex min-w-max gap-1 rounded-2xl border border-border bg-card p-1 shadow-sm">
      {TABS.map((tab) => (
        <li key={tab}>
          <a
            href={tabHref(tab, language)}
            aria-current={tab === active ? 'page' : undefined}
            className={`block rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
              tab === active
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-primary/10 hover:text-primary'
            }`}
          >
            {t(`portal.tabs.${tab}`)}
          </a>
        </li>
      ))}
      {manager ? (
        <li>
          <a
            href={`/team/?lang=${language}`}
            className="block rounded-xl px-3.5 py-2 text-sm font-semibold text-muted-foreground hover:bg-primary/10 hover:text-primary"
          >
            {t('portal.quick.team')}
          </a>
        </li>
      ) : null}
    </ul>
  </nav>
);
