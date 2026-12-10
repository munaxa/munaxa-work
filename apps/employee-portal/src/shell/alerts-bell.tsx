import type { ReactNode } from 'react';

import { Icon } from './icons';
import { named, type Language, type Translate } from './locale';
import { tabHref } from './portal-tabs';

/** An announcement the reader has not opened yet, as the bell lists it. */
export interface UnreadAnnouncement {
  readonly announcementId: string;
  readonly title: { readonly en?: string; readonly ar?: string };
}

const MAX_LISTED = 5;

const AlertList = ({
  unread,
  missedPunches,
  t,
  language,
}: {
  readonly unread: readonly UnreadAnnouncement[];
  readonly missedPunches: number;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <ul className="flex flex-col gap-0.5 pt-2 text-sm">
    {missedPunches === 0 ? null : (
      <li>
        <a className="me-menu-link" href={tabHref('attendance', language, '/requests')}>
          <Icon name="calendarX" size={18} />
          <span>
            {missedPunches === 1
              ? t('ui.alerts.missedOne')
              : t('ui.alerts.missedMany', { count: `${missedPunches}` })}
          </span>
        </a>
      </li>
    )}
    {unread.slice(0, MAX_LISTED).map((item) => (
      <li key={item.announcementId}>
        <a
          className="me-menu-link"
          href={`${tabHref('announcements', language)}#a-${item.announcementId}`}
        >
          <Icon name="megaphone" size={18} />
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted-foreground">
              {t('ui.alerts.newAnnouncement')}
            </span>
            <span className="block truncate font-semibold">
              {named(item.title, language) ?? '—'}
            </span>
          </span>
        </a>
      </li>
    ))}
    {unread.length > MAX_LISTED ? (
      <li className="mt-1 border-t border-border pt-1">
        <a className="me-menu-link justify-center" href={tabHref('announcements', language)}>
          {t('ui.seeAll')}
        </a>
      </li>
    ) : null}
  </ul>
);

/**
 * The bell in the top bar, for every employee (owner mockups, 10 Dec 2026, like the bell in the
 * phone app): a count of what still needs the reader, and a short list of it. It holds only what
 * is still open: announcements not yet opened, and days with a missed clock-in or clock-out that
 * HR has not fixed yet. Opening an announcement, or HR fixing the day, takes it off the bell.
 *
 * A native disclosure, so it opens with the keyboard and without script.
 */
export const AlertsBell = ({
  unread,
  missedPunches,
  t,
  language,
}: {
  readonly unread: readonly UnreadAnnouncement[];
  readonly missedPunches: number;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const count = unread.length + (missedPunches > 0 ? 1 : 0);

  return (
    <details className="me-bell relative">
      <summary
        className="relative flex size-10 cursor-pointer list-none items-center justify-center rounded-xl hover:bg-muted"
        aria-label={
          count === 0 ? t('ui.alerts.title') : t('ui.alerts.titleCount', { count: `${count}` })
        }
      >
        <Icon name="bell" />
        {count === 0 ? null : (
          <span
            aria-hidden="true"
            className="me-bell-count absolute -top-0.5 -end-0.5 inline-flex min-w-5 items-center justify-center rounded-full px-1 text-[0.7rem] font-bold"
          >
            {count > 9 ? '9+' : count}
          </span>
        )}
      </summary>
      <div className="absolute end-0 top-12 z-30 w-80 max-w-[90vw] rounded-2xl border border-border bg-card p-2 text-card-foreground shadow-xl">
        <p className="border-b border-border px-3 pt-1 pb-2 font-semibold">
          {t('ui.alerts.title')}
        </p>
        {count === 0 ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">{t('ui.alerts.empty')}</p>
        ) : (
          <AlertList unread={unread} missedPunches={missedPunches} t={t} language={language} />
        )}
      </div>
    </details>
  );
};
