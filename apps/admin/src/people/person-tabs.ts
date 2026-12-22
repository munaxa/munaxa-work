import type { FolderTab } from '../shell/folder-tabs';
import type { Language, Translate } from '../shell/locale';

/**
 * The tabs of the one employee page (owner 22 Dec 2026: "one profile, all data and job"). Six in
 * view and the rest under More, the way the owner picked for School. A tab is an address
 * (`?tab=`), so a link to "Rania's leave" can be shared.
 */
export const PERSON_TABS = [
  'personal',
  'job',
  'attendance',
  'leave',
  'pay',
  'documents',
  'more',
] as const;
export type PersonTab = (typeof PERSON_TABS)[number];

/** Tabs that need a job; a person never hired has only Personal. */
export const JOB_TABS: ReadonlySet<PersonTab> = new Set([
  'job',
  'attendance',
  'leave',
  'pay',
  'documents',
  'more',
]);

export const personTabOf = (requested: string | undefined): PersonTab =>
  PERSON_TABS.find((tab) => tab === requested) ?? 'personal';

export const personHref = (personId: string, language: Language, tab?: PersonTab): string => {
  const query = new URLSearchParams({ lang: language });
  if (tab !== undefined && tab !== 'personal') query.set('tab', tab);
  return `/people/${encodeURIComponent(personId)}?${query.toString()}`;
};

/**
 * Where an old job address (`/employment/<id>?tab=…`) now opens: the person's page, on the tab
 * that holds what the old tab held.
 */
const FROM_JOB_TAB: Readonly<Record<string, PersonTab>> = {
  overview: 'job',
  job: 'job',
  leave: 'leave',
  attendance: 'attendance',
  documents: 'documents',
  growth: 'more',
  company: 'more',
};

export const tabForJobTab = (old: string | undefined): PersonTab =>
  old === undefined ? 'job' : (FROM_JOB_TAB[old] ?? 'job');

export const personTabs = (
  t: Translate,
  personId: string,
  language: Language,
  hired: boolean,
): readonly FolderTab[] =>
  PERSON_TABS.filter((tab) => hired || !JOB_TABS.has(tab)).map((tab) => ({
    key: tab,
    label: t(`admin.personTabs.${tab}`),
    href: personHref(personId, language, tab),
  }));
