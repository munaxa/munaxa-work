import type { ReactNode } from 'react';

/**
 * The underline tabs the redesigned pages share (owner, 13 Dec 2026): Letters, Announcements,
 * Assets, Approvals. Plain links, so a tab is an address that can be shared and reloaded.
 */

export interface PageTab {
  readonly key: string;
  readonly label: string;
  readonly href: string;
  /** A small count beside the label. */
  readonly count?: number;
}

export const PageTabs = ({
  label,
  tabs,
  current,
}: {
  readonly label: string;
  readonly tabs: readonly PageTab[];
  readonly current: string;
}): ReactNode => (
  <nav aria-label={label}>
    <ul className="flex flex-wrap gap-6 border-b border-border">
      {tabs.map((tab) => (
        <li key={tab.key}>
          <a
            data-soft-link
            href={tab.href}
            aria-current={tab.key === current ? 'page' : undefined}
            className={`inline-flex items-center gap-2 border-b-2 px-1 pb-2.5 text-[15px] font-semibold transition-colors ${
              tab.key === current
                ? 'border-[#5b1a2b] text-[#5b1a2b]'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
            {tab.count === undefined || tab.count === 0 ? null : (
              <span className="rounded-full bg-[#f6eef1] px-2 text-xs text-[#5b1a2b] tabular-nums">
                {tab.count}
              </span>
            )}
          </a>
        </li>
      ))}
    </ul>
  </nav>
);

/** A small coloured word for a state: waiting, approved, done, refused. */
export type PillTone = 'waiting' | 'approved' | 'done' | 'refused' | 'neutral';

const PILL: Readonly<Record<PillTone, string>> = {
  waiting: 'bg-amber-50 text-amber-800',
  approved: 'bg-sky-50 text-sky-800',
  done: 'bg-emerald-50 text-emerald-800',
  refused: 'bg-red-50 text-red-800',
  neutral: 'bg-muted text-muted-foreground',
};

export const Pill = ({
  tone,
  children,
}: {
  readonly tone: PillTone;
  readonly children: ReactNode;
}): ReactNode => (
  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${PILL[tone]}`}>
    {children}
  </span>
);

/** The page heading every redesigned page opens with, and its buttons on the other side. */
export const PageHeading = ({
  title,
  lead,
  children,
}: {
  readonly title: string;
  readonly lead?: string;
  readonly children?: ReactNode;
}): ReactNode => (
  <header className="flex flex-wrap items-end justify-between gap-4">
    <div className="flex flex-col gap-1">
      <h1 className="font-display text-3xl font-semibold">{title}</h1>
      {lead === undefined ? null : <p className="text-sm text-muted-foreground">{lead}</p>}
    </div>
    {children === undefined ? null : <div className="flex flex-wrap gap-2">{children}</div>}
  </header>
);

export const BUTTON_PRIMARY =
  'inline-flex items-center rounded-md bg-[#5b1a2b] px-4 py-2 text-sm font-medium text-white hover:bg-[#3b0d22]';
export const BUTTON_OUTLINE =
  'inline-flex items-center rounded-md border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-muted';
