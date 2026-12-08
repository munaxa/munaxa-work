import type { ReactNode } from 'react';

import type { WaitingItem } from '../team/waiting';
import type { Translate } from './locale';

/**
 * The bell in the top bar (owner, 8 Dec 2026): a red number while requests or claims wait for the
 * manager's answer; a click lists them, and each one goes to its own card on the page, where it is
 * answered. A native disclosure: it opens with the keyboard and works without script.
 */
export const WaitingBell = ({
  items,
  t,
}: {
  readonly items: readonly WaitingItem[];
  readonly t: Translate;
}): ReactNode => {
  const count = items.length;
  const label =
    count === 0 ? t('portal.waiting.none') : t('portal.waiting.count', { count: String(count) });

  return (
    <details className="waiting-bell relative">
      <summary
        aria-label={label}
        title={label}
        className="relative flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full bg-white/15"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6v-5a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1z" />
        </svg>
        {count > 0 ? (
          <span className="waiting-count absolute -end-1 -top-1 min-w-5 rounded-full px-1 text-center text-xs leading-5 font-bold">
            {count > 99 ? '99+' : count}
          </span>
        ) : null}
      </summary>
      <div className="waiting-panel absolute end-0 top-12 z-10 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-card p-3 text-card-foreground shadow-xl">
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
                  href={`#${item.anchor}`}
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
