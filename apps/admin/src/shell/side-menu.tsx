import type { ReactNode } from 'react';

import { UiIcon } from './ui-icons';

/**
 * A settings page's own menu (owner, 14 Dec 2026: "separate with lines, its not clear where to
 * click"): a white card, each group under a light heading strip, a line between every row and an
 * arrow on each, the open page marked with a maroon bar. Used by Settings > Pay and Company
 * structure, so the two look and work the same.
 */

export const SideMenu = ({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode => (
  <nav
    aria-label={label}
    className="flex flex-col self-start overflow-hidden rounded-2xl border border-[#e6dfe3] bg-white shadow-sm"
  >
    {children}
  </nav>
);

export const SideMenuGroup = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactNode => (
  <div className="flex flex-col border-t border-[#e6dfe3] first:border-t-0">
    <span className="bg-[#fbf7f9] px-4 pt-3 pb-2 text-xs font-bold tracking-wide text-[#6b5f66] uppercase">
      {title}
    </span>
    <div className="flex flex-col">{children}</div>
  </div>
);

export const SideMenuRow = ({
  href,
  current,
  count,
  children,
}: {
  readonly href: string;
  readonly current: boolean;
  /** How many there are, shown before the arrow. */
  readonly count?: number;
  readonly children: ReactNode;
}): ReactNode => (
  <a
    data-soft-link
    href={href}
    aria-current={current ? 'page' : undefined}
    className={`flex items-center justify-between gap-2 border-t border-[#efe7eb] px-4 py-3 text-sm transition-colors first:border-t-0 ${
      current
        ? 'bg-[#f7eef2] font-semibold text-[#3b0d22] shadow-[inset_3px_0_0_#6e1e43] rtl:shadow-[inset_-3px_0_0_#6e1e43]'
        : 'text-foreground hover:bg-[#faf6f8]'
    }`}
  >
    <span>{children}</span>
    <span className="flex shrink-0 items-center gap-2">
      {count === undefined ? null : (
        <span className="text-muted-foreground tabular-nums">{count}</span>
      )}
      <UiIcon
        name="chevronRight"
        size={16}
        className={`rtl:-scale-x-100 ${current ? 'text-[#6e1e43]' : 'text-muted-foreground'}`}
      />
    </span>
  </a>
);
