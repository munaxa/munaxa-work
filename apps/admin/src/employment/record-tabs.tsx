import type { ReactNode } from 'react';

import type { Language } from '../shell/locale';

/**
 * The tabs of the redesigned employee profile (owner-approved 2026-11-30, step 4 of 6).
 *
 * Eleven sections down one page become seven tabs. A tab is a link (`?tab=`), not client state:
 * the address says what is shown, it works without a script, and a link to "Rania's leave" can be
 * shared. Every tab keeps the profile header and the reader's `asOf`, so changing tab never changes
 * which moment of the record is being read.
 */

export const RECORD_TABS = [
  'overview',
  'job',
  'leave',
  'attendance',
  'documents',
  'growth',
  'company',
] as const;
export type RecordTab = (typeof RECORD_TABS)[number];

export const recordTabOf = (requested: string | undefined): RecordTab =>
  RECORD_TABS.find((tab) => tab === requested) ?? 'overview';

export const recordTabHref = (
  employmentId: string,
  tab: RecordTab,
  language: Language,
  asOf: string | undefined,
): string => {
  const query = new URLSearchParams({ tab, lang: language });
  if (asOf !== undefined) query.set('asOf', asOf);
  return `/employment/${encodeURIComponent(employmentId)}?${query.toString()}`;
};

export const RecordTabs = ({
  t,
  language,
  employmentId,
  current,
  asOf,
}: {
  readonly t: (key: string) => string;
  readonly language: Language;
  readonly employmentId: string;
  readonly current: RecordTab;
  readonly asOf: string | undefined;
}): ReactNode => (
  <nav aria-label={t('admin.recordTabs.label')} className="border-b border-border">
    <ul className="-mb-px flex flex-wrap gap-1">
      {RECORD_TABS.map((tab) => (
        <li key={tab}>
          <a
            href={recordTabHref(employmentId, tab, language, asOf)}
            aria-current={tab === current ? 'page' : undefined}
            className={
              tab === current
                ? 'block border-b-2 border-primary px-3.5 py-2.5 text-sm font-semibold text-primary'
                : 'block border-b-2 border-transparent px-3.5 py-2.5 text-sm text-muted-foreground hover:text-foreground'
            }
          >
            {t(`admin.recordTabs.${tab}`)}
          </a>
        </li>
      ))}
    </ul>
  </nav>
);

/** The person's initials for the profile header, from the name as shown; none for an ID. */
export const initialsOf = (name: string | undefined): string | undefined => {
  if (name === undefined) return undefined;
  const letters = name
    .trim()
    .split(/\s+/)
    .filter((part) => part !== '')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase());
  return letters.length === 0 ? undefined : letters.join('');
};
