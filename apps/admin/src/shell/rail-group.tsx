'use client';

import { useId, type ReactNode } from 'react';

import { GROUP_ICON } from './navigation';
import { navIcon } from './nav-icons';
import { IDLE, ROW } from './rail-parts';
import type { RailGroup, RailItem, RailLabels } from './work-nav';

/**
 * A menu group of the 10 Dec 2026 rail (owner mockups): the group is a row with its icon and a
 * chevron that opens it, and its screens are listed under it with a dot, as the mockups draw
 * "People ▾ All employees, Employment, Organization, Hiring".
 *
 * - The group holding the current screen is always open; the ones a person opens stay open on the
 *   next page (remembered in this browser, as the folders are).
 * - Collapsed, the group is its icon, and pointing at it or tabbing to it shows its screens beside
 *   the rail.
 */

const GroupChevron = ({ open }: { readonly open: boolean }): ReactNode => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    className={`ms-auto size-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
);

/**
 * The screens a group lists. The Employees folder opens flat, as the mockup lists "All employees"
 * and "Employment" straight under People; every other folder keeps its own screens inside it.
 */
const listed = (items: readonly RailItem[]): readonly RailItem[] =>
  items.flatMap((item) => (item.key === 'employees' ? (item.children ?? [item]) : [item]));

const holdsCurrent = (item: RailItem): boolean =>
  item.current || (item.children ?? []).some((child) => child.current);

export const RailGroupView = ({
  group,
  labels,
  collapsed,
  open,
  onToggle,
  renderItem,
  renderIcon,
}: {
  readonly group: RailGroup;
  readonly labels: RailLabels;
  readonly collapsed: boolean;
  readonly open: ReadonlySet<string>;
  readonly onToggle: (key: string, open: boolean) => void;
  /** One of the group's screens, drawn with a dot. */
  readonly renderItem: (item: RailItem) => ReactNode;
  /** The collapsed rail's icon with its screens beside it. */
  readonly renderIcon: (item: RailItem) => ReactNode;
}): ReactNode => {
  const list = useId();
  const key = `group:${group.key}`;
  const title = group.title ?? '';
  const current = group.items.some(holdsCurrent);
  const first = group.items[0];
  if (first === undefined) return null;

  if (collapsed) {
    return renderIcon({
      key: GROUP_ICON[group.key] ?? first.key,
      href: first.href,
      label: title,
      current: false,
      children: group.items.flatMap((item) => item.children ?? [item]),
    });
  }

  const isOpen = current || open.has(key);
  return (
    <div className={`flex flex-col ${group.key === 'settings' ? 'work-rail-settings' : ''}`}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={list}
        aria-label={`${labels.open}: ${title}`}
        onClick={() => {
          onToggle(key, !isOpen);
        }}
        className={`work-rail-group ${ROW} w-full text-start ${current ? 'work-rail-open text-foreground' : IDLE}`}
      >
        <span className="shrink-0" aria-hidden="true">
          {navIcon(GROUP_ICON[group.key] ?? first.key)}
        </span>
        <span className="truncate">{title}</span>
        <GroupChevron open={isOpen} />
      </button>
      <ul id={list} hidden={!isOpen} className="work-rail-group-items flex flex-col gap-0.5 py-0.5">
        {listed(group.items).map((item) => (
          <li key={item.key}>{renderItem(item)}</li>
        ))}
      </ul>
    </div>
  );
};
