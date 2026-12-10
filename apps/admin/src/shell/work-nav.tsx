'use client';

import { useId, useState, type ReactNode } from 'react';
import { useAppShell } from '@munaxa/ui';

import { navIcon } from './nav-icons';
import { CURRENT, Chevron, IDLE, ROW, useOpenFolders } from './rail-parts';
import { RailGroupView } from './rail-group';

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

const Count = ({ value, tone }: { readonly value: number; readonly tone?: string }): ReactNode =>
  value > 0 ? (
    <span className={`work-rail-count ms-auto shrink-0 ${tone ?? ''}`}>
      {value > 99 ? '99+' : value}
    </span>
  ) : null;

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

/** A folder, open: its link, its toggle, and the screens inside it. */
export const Folder = ({
  item,
  labels,
  open,
  onToggle,
  dot = false,
}: {
  readonly item: RailItem;
  readonly labels: RailLabels;
  readonly open: boolean;
  readonly onToggle: (open: boolean) => void;
  /** Inside a menu group: a dot instead of the icon, as the group's screens are drawn. */
  readonly dot?: boolean;
}): ReactNode => {
  const list = useId();
  const children = item.children ?? [];
  const holdsCurrent = children.some((child) => child.current);
  return (
    <div className="work-rail-folder flex flex-col">
      <div className="relative flex items-center">
        <a
          href={item.href}
          className={`${ROW} w-full pe-9 ${dot ? 'work-rail-dot work-rail-child' : ''} ${holdsCurrent ? 'work-rail-open text-foreground' : IDLE}`}
        >
          {dot ? null : (
            <span className="shrink-0" aria-hidden="true">
              {navIcon(item.key)}
            </span>
          )}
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

/** A screen of its own at the top level, or (with a dot) one of a menu group's screens. */
export const Leaf = ({
  item,
  dot = false,
}: {
  readonly item: RailItem;
  readonly dot?: boolean;
}): ReactNode => (
  <a
    href={item.href}
    aria-current={item.current ? 'page' : undefined}
    className={`${ROW} ${dot ? 'work-rail-dot work-rail-child' : ''} ${item.current ? CURRENT : IDLE}`}
  >
    {dot ? null : (
      <span className="shrink-0" aria-hidden="true">
        {navIcon(item.key)}
      </span>
    )}
    <span className="truncate">{item.label}</span>
    {item.badge === undefined ? null : <Count value={item.badge} />}
  </a>
);

/** Collapsed: the icon, and its screens beside the rail while it is pointed at or focused. */
export const IconItem = ({ item }: { readonly item: RailItem }): ReactNode => {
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

export const Item = ({
  item,
  labels,
  collapsed,
  open,
  onToggle,
  dot = false,
}: {
  readonly item: RailItem;
  readonly labels: RailLabels;
  readonly collapsed: boolean;
  readonly open: ReadonlySet<string>;
  readonly onToggle: (key: string, open: boolean) => void;
  readonly dot?: boolean;
}): ReactNode => {
  if (collapsed) return <IconItem item={item} />;
  if (item.children === undefined) return <Leaf item={item} dot={dot} />;
  const holdsCurrent = item.children.some((child) => child.current);
  return (
    <Folder
      item={item}
      labels={labels}
      dot={dot}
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
      className={`work-nav flex flex-1 flex-col ${collapsed ? 'gap-2' : 'gap-1'}`}
    >
      {groups.map((group) =>
        group.title === undefined ? (
          <div key={group.key} className="flex flex-col gap-1">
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
        ) : (
          <RailGroupView
            key={group.key}
            group={group}
            labels={labels}
            collapsed={collapsed}
            open={open}
            onToggle={toggle}
            renderItem={(item) => (
              <Item
                item={item}
                labels={labels}
                collapsed={false}
                open={open}
                onToggle={toggle}
                dot
              />
            )}
            renderIcon={(item) => <IconItem item={item} />}
          />
        ),
      )}
    </nav>
  );
};
