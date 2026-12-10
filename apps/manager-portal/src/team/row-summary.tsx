import type { ReactNode } from 'react';

import { Icon, type IconName } from '../shell/icons';

/**
 * A team row as it shows closed (redesign, 10 Dec 2026): its icon, whose it is when the whole
 * team is shown, its type and day, the amount or days, where it stands, and the eye that opens it.
 */
export const RowSummary = ({
  icon,
  tone,
  person,
  title,
  when,
  figure,
  status,
  detailsLabel,
}: {
  readonly icon: IconName;
  readonly tone: 'rose' | 'lavender';
  readonly person: string | undefined;
  readonly title: string;
  readonly when: string;
  readonly figure: string;
  readonly status: ReactNode;
  readonly detailsLabel: string;
}): ReactNode => (
  <summary className="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-3 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,10rem)_minmax(0,11rem)_auto]">
    <span
      className={`me-tile-icon me-tone-${tone} inline-flex size-11 items-center justify-center rounded-xl`}
    >
      <Icon name={icon} />
    </span>
    <span className="flex min-w-0 flex-col">
      {person === undefined ? null : (
        <span className="truncate text-xs font-semibold text-primary">{person}</span>
      )}
      <span className="truncate font-semibold">{title}</span>
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Icon name="calendar" size={14} />
        <span>{when}</span>
      </span>
      <span className="mt-1 md:hidden">{status}</span>
    </span>
    <span className="hidden font-semibold md:block">
      <bdi>{figure}</bdi>
    </span>
    <span className="hidden md:block">{status}</span>
    <span
      className="me-chip inline-flex size-9 items-center justify-center rounded-full"
      aria-label={detailsLabel}
      title={detailsLabel}
    >
      <Icon name="eye" size={18} />
    </span>
  </summary>
);
