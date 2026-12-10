import { BASE_PATH } from './base-path';
import type { Language } from './locale';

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
