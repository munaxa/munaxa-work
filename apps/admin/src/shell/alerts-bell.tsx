import type { ReactNode } from 'react';

import type { Translate } from './locale';
import { hrefIn } from './navigation';
import type { RailCounts } from './shell-session';
import { UiIcon } from './ui-icons';

/**
 * The admin top bar's bell (owner pick, 10 Dec 2026): what is waiting for the reader, from the same
 * three counts the menu already shows beside Approvals, Attendance and Leave. It reads nothing of
 * its own, so it adds no request and shows only what the reader's role can already open; a count
 * the server did not answer is left out rather than said as zero.
 *
 * A disclosure rather than script, so it opens with the keyboard and without JavaScript.
 */

const ALERTS = [
  { key: 'approvals', href: '/approvals', icon: 'clipboardCheck' },
  { key: 'attendance', href: '/attendance?view=exceptions', icon: 'clock' },
  { key: 'leave', href: '/leave', icon: 'calendar' },
] as const;

export const alertsOf = (
  counts: RailCounts | undefined,
): readonly { readonly key: (typeof ALERTS)[number]['key']; readonly count: number }[] =>
  ALERTS.flatMap((alert) => {
    const count = counts?.[alert.key];
    return count === undefined || count <= 0 ? [] : [{ key: alert.key, count }];
  });

export const AlertsBell = ({
  t,
  language,
  counts,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly counts: RailCounts | undefined;
}): ReactNode => {
  const waiting = alertsOf(counts);
  const total = waiting.reduce((sum, alert) => sum + alert.count, 0);
  return (
    <details className="work-bell relative">
      <summary
        className="relative flex size-10 cursor-pointer list-none items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={
          total === 0 ? t('admin.shell.alerts') : `${t('admin.shell.alerts')}: ${String(total)}`
        }
      >
        <UiIcon name="bell" size={22} />
        {total === 0 ? null : (
          <span
            aria-hidden="true"
            className="work-dot absolute end-2 top-2 size-2.5 rounded-full ring-2 ring-background"
          />
        )}
      </summary>
      <div className="absolute end-0 top-12 z-30 w-72 rounded-2xl border border-border bg-card p-2 text-card-foreground shadow-xl">
        <p className="px-3 pt-1 pb-2 font-semibold">{t('admin.shell.alerts')}</p>
        {waiting.length === 0 ? (
          <p className="px-3 pb-2 text-sm text-muted-foreground">{t('admin.shell.alertsNone')}</p>
        ) : (
          <ul className="flex flex-col gap-0.5 text-sm">
            {waiting.map((alert) => {
              const entry = ALERTS.find((each) => each.key === alert.key);
              if (entry === undefined) return null;
              return (
                <li key={alert.key}>
                  <a className="work-menu-link" href={hrefIn(entry.href, language)}>
                    <span className="text-primary">
                      <UiIcon name={entry.icon} size={18} />
                    </span>
                    <span className="flex-1">{t(`admin.shell.alert.${alert.key}`)}</span>
                    <span className="work-tone-rose rounded-full px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--work-ink)]">
                      {alert.count > 99 ? '99+' : alert.count}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </details>
  );
};
