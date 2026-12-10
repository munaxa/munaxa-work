import type { ReactNode } from 'react';

import type { WaitingItem } from '../team/waiting';
import { Icon } from './icons';
import type { Translate } from './locale';

/**
 * The bell in the top bar (owner, 8 Dec 2026; restyled with the website, 10 Dec 2026): a red number while requests or claims wait for the
 * manager's answer; a click lists them, and each one goes to its own card on the page, where it is
 * answered. A native disclosure: it opens with the keyboard and works without script.
 */
export const WaitingBell = ({
  items,
  t,
  pageHref,
}: {
  readonly items: readonly WaitingItem[];
  /** The whole team's page, where every waiting item has its card. */
  readonly pageHref: string;
  readonly t: Translate;
}): ReactNode => {
  const count = items.length;
  const label =
    count === 0 ? t('portal.waiting.none') : t('portal.waiting.count', { count: String(count) });

  return (
    <details className="me-bell relative">
      <summary
        aria-label={label}
        title={label}
        className="relative flex size-10 cursor-pointer list-none items-center justify-center rounded-xl hover:bg-muted"
      >
        <Icon name="bell" />
        {count > 0 ? (
          <span
            aria-hidden="true"
            className="me-bell-count absolute -end-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full px-1 text-[0.7rem] font-bold"
          >
            {count > 99 ? '99+' : count}
          </span>
        ) : null}
      </summary>
      <div className="absolute end-0 top-12 z-30 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-xl">
        <p className="px-1 pb-2 font-semibold">
          {t('portal.waiting.title', { count: String(count) })}
        </p>
        {count === 0 ? (
          <p className="px-1 pb-1 text-sm text-muted-foreground">{t('team.noPending')}</p>
        ) : (
          <ul className="flex flex-col">
            {items.map((item) => (
              <li key={item.anchor} className="border-t border-border">
                <a
                  href={`${pageHref}#${item.anchor}`}
                  className="flex items-start gap-3 rounded-md px-1 py-2 hover:bg-muted"
                >
                  <span
                    aria-hidden="true"
                    className="waiting-dot mt-1.5 h-2 w-2 flex-none rounded-full"
                  />
                  <span className="flex flex-col">
                    <strong className="text-sm">{item.name}</strong>
                    <span className="text-xs text-muted-foreground">{item.detail}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
};
