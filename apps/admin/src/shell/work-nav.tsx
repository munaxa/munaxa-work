'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { useAppShell } from '@munaxa/ui';

import { navIcon } from './nav-icons';

/**
 * The rail's menu (6 Dec 2026, owner-approved): groups of screens, and folders that open to show
 * the screens inside them — Attendance's views and Clock-in areas, Leave's requests, balances,
 * claims and set-up, Payroll's runs, periods and set-up — so nothing is reached through a tab or a
 * button on another page any more.
 *
 * The platform's `SidebarNav` draws one level only, so this draws the same rows (the same classes,
 * so `globals.css`'s `.work-rail` colours apply unchanged) and adds the second level:
 *
 * - **A folder's row is a link and a toggle.** The link goes to its first screen; the chevron beside
 *   it opens or closes it without leaving the page. The folder holding the current screen is always
 *   open, and the ones a person opens stay open on the next page (remembered in this browser).
 * - **Collapsed, the rail is icons only.** A folder's icon opens its first screen, and pointing at it
 *   or tabbing to it shows its screens beside the rail, so the second level is never out of reach.
 * - **Every count is the server's**, passed in; the rail only draws it.
 */

export interface RailItem {
  readonly key: string;
  readonly href: string;
  readonly label: string;
  readonly current: boolean;
  readonly setup?: boolean;
  readonly badge?: number;
  readonly children?: readonly RailItem[];
}

export interface RailGroup {
  readonly key: string;
  readonly title?: string;
  readonly items: readonly RailItem[];
}

export interface RailLabels {
  readonly navigation: string;
  readonly open: string;
  readonly setup: string;
}

const REMEMBERED = 'munaxa-work.rail.open';

const readRemembered = (): readonly string[] => {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(REMEMBERED) ?? '[]');
    return Array.isArray(value)
      ? value.filter((key): key is string => typeof key === 'string')
      : [];
  } catch {
    return [];
  }
};

/** The folders a person has opened, kept in this browser so the rail looks the same next page. */
const useOpenFolders = (): readonly [ReadonlySet<string>, (key: string, open: boolean) => void] => {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    setOpen(new Set(readRemembered()));
  }, []);
  const toggle = (key: string, next: boolean): void => {
    setOpen((was) => {
      const now = new Set(was);
      if (next) now.add(key);
      else now.delete(key);
      try {
        window.localStorage.setItem(REMEMBERED, JSON.stringify([...now]));
      } catch {
        // A private window may refuse storage; the rail still works, it only forgets.
      }
      return now;
    });
  };
  return [open, toggle];
};

const Count = ({ value, tone }: { readonly value: number; readonly tone?: string }): ReactNode =>
  value > 0 ? (
    <span className={`work-rail-count ms-auto shrink-0 ${tone ?? ''}`}>
      {value > 99 ? '99+' : value}
    </span>
  ) : null;

const ROW =
  'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const IDLE = 'text-muted-foreground hover:bg-muted hover:text-foreground';
const CURRENT = 'bg-primary font-medium text-primary-foreground';

/** A screen inside a folder: no icon, a gear when it is set-up, its own count. */
const ChildLink = ({ item, labels }: { readonly item: RailItem; readonly labels: RailLabels }) => (
  <a
    href={item.href}
    aria-current={item.current ? 'page' : undefined}
    className={`work-rail-child ${ROW} ${item.current ? CURRENT : IDLE}`}
  >
    <span className="min-w-0 leading-snug">{item.label}</span>
    {item.badge === undefined ? null : <Count value={item.badge} tone="work-rail-count-warn" />}
    {item.setup ? (
      <span className="work-rail-gear ms-auto shrink-0" title={labels.setup}>
        {navIcon('settings')}
        <span className="sr-only">{labels.setup}</span>
      </span>
    ) : null}
  </a>
);

const Chevron = ({ open }: { readonly open: boolean }): ReactNode => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    className={`size-3.5 transition-transform ${open ? 'rotate-90' : 'rtl:rotate-180'}`}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m9 18 6-6-6-6" />
  </svg>
);

/** A folder, open: its link, its toggle, and the screens inside it. */
const Folder = ({
  item,
  labels,
  open,
  onToggle,
}: {
  readonly item: RailItem;
  readonly labels: RailLabels;
  readonly open: boolean;
  readonly onToggle: (open: boolean) => void;
}): ReactNode => {
  const list = useId();
  const children = item.children ?? [];
  const holdsCurrent = children.some((child) => child.current);
  return (
    <div className="work-rail-folder flex flex-col">
      <div className="relative flex items-center">
        <a
          href={item.href}
          className={`${ROW} w-full pe-9 ${holdsCurrent ? 'work-rail-open text-foreground' : IDLE}`}
        >
          <span className="shrink-0" aria-hidden="true">
            {navIcon(item.key)}
          </span>
          <span className="truncate">{item.label}</span>
          {open || item.badge === undefined ? null : <Count value={item.badge} />}
        </a>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={list}
          aria-label={`${labels.open}: ${item.label}`}
          onClick={() => {
            onToggle(!open);
          }}
          className="work-rail-toggle absolute end-1.5 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Chevron open={open} />
        </button>
      </div>
      <ul id={list} hidden={!open} className="work-rail-children flex flex-col gap-0.5">
        {children.map((child) => (
          <li key={child.key}>
            <ChildLink item={child} labels={labels} />
          </li>
        ))}
      </ul>
    </div>
  );
};

/** A screen of its own at the top level. */
const Leaf = ({ item }: { readonly item: RailItem }): ReactNode => (
  <a
    href={item.href}
    aria-current={item.current ? 'page' : undefined}
    className={`${ROW} ${item.current ? CURRENT : IDLE}`}
  >
    <span className="shrink-0" aria-hidden="true">
      {navIcon(item.key)}
    </span>
    <span className="truncate">{item.label}</span>
    {item.badge === undefined ? null : <Count value={item.badge} />}
  </a>
);

/** Collapsed: the icon, and its screens beside the rail while it is pointed at or focused. */
const IconItem = ({ item }: { readonly item: RailItem }): ReactNode => {
  const [top, setTop] = useState<number | undefined>(undefined);
  const current = item.current || (item.children ?? []).some((child) => child.current);
  const show = (target: HTMLElement): void => {
    if (item.children !== undefined) setTop(target.getBoundingClientRect().top);
  };
  return (
    <div
      className="relative"
      onMouseEnter={(event) => {
        show(event.currentTarget);
      }}
      onMouseLeave={() => {
        setTop(undefined);
      }}
      onFocus={(event) => {
        show(event.currentTarget);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setTop(undefined);
      }}
    >
      <a
        href={item.href}
        title={item.label}
        aria-current={item.current ? 'page' : undefined}
        className={`flex justify-center rounded-lg py-2.5 ${current ? CURRENT : IDLE}`}
      >
        <span aria-hidden="true">{navIcon(item.key)}</span>
        <span className="sr-only">{item.label}</span>
      </a>
      {top === undefined || item.children === undefined ? null : (
        <div className="work-rail-flyout" style={{ top }}>
          <p className="work-rail-flyout-title">{item.label}</p>
          {item.children.map((child) => (
            <a key={child.key} href={child.href} aria-current={child.current ? 'page' : undefined}>
              {child.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
};

const Item = ({
  item,
  labels,
  collapsed,
  open,
  onToggle,
}: {
  readonly item: RailItem;
  readonly labels: RailLabels;
  readonly collapsed: boolean;
  readonly open: ReadonlySet<string>;
  readonly onToggle: (key: string, open: boolean) => void;
}): ReactNode => {
  if (collapsed) return <IconItem item={item} />;
  if (item.children === undefined) return <Leaf item={item} />;
  const holdsCurrent = item.children.some((child) => child.current);
  return (
    <Folder
      item={item}
      labels={labels}
      open={holdsCurrent || open.has(item.key)}
      onToggle={(next) => {
        onToggle(item.key, next);
      }}
    />
  );
};

export const WorkNav = ({
  groups,
  labels,
  collapsed: collapsedProp,
}: {
  readonly groups: readonly RailGroup[];
  readonly labels: RailLabels;
  /** Force the full rail (the phone drawer). Defaults to the shell's collapsed state. */
  readonly collapsed?: boolean;
}): ReactNode => {
  const shell = useAppShell();
  const collapsed = collapsedProp ?? shell.collapsed;
  const [open, toggle] = useOpenFolders();
  return (
    <nav
      aria-label={labels.navigation}
      className={`work-nav flex flex-1 flex-col ${collapsed ? 'gap-2' : 'gap-5'}`}
    >
      {groups.map((group) => (
        <div
          key={group.key}
          className={`flex flex-col gap-1 ${group.key === 'settings' ? 'work-rail-settings' : ''}`}
        >
          {group.title === undefined ? null : collapsed ? (
            <div className="mx-auto my-1 h-px w-6 bg-border" aria-hidden="true" />
          ) : (
            <p className="px-3 pb-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              {group.title}
            </p>
          )}
          {group.items.map((item) => (
            <Item
              key={item.key}
              item={item}
              labels={labels}
              collapsed={collapsed}
              open={open}
              onToggle={toggle}
            />
          ))}
        </div>
      ))}
    </nav>
  );
};
