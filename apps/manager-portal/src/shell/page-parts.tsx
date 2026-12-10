import type { ReactNode } from 'react';

import { BASE_PATH } from './base-path';
import { Icon, type IconName } from './icons';

/**
 * The building blocks every page of the redesigned employee and team websites shares (owner mockups,
 * 10 Dec 2026): the maroon banner at the top, the tinted number tiles under it, and the white
 * panels with an icon and a title.
 */

/**
 * The banner's picture: Petra, the owner's own image (he confirmed it is his, 10 Dec 2026), on
 * the end side, fading into the maroon so the title stays readable in either direction.
 */
const BannerPicture = (): ReactNode => (
  <img
    src={`${BASE_PATH}/images/petra-banner.jpg`}
    alt=""
    aria-hidden="true"
    loading="eager"
    decoding="async"
    className="me-banner-picture pointer-events-none absolute inset-y-0 end-0 h-full w-[68%] object-cover"
  />
);

/** A page's banner: its icon in a white circle, its title and one line about it. */
export const PageBanner = ({
  icon,
  title,
  lead,
  badge,
  action,
  children,
}: {
  readonly icon?: IconName;
  readonly title: string;
  readonly lead?: ReactNode;
  /** In place of the icon, for example the reader's initials. */
  readonly badge?: ReactNode;
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}): ReactNode => (
  <section className="me-banner relative overflow-hidden rounded-2xl px-5 py-5 sm:px-7 sm:py-6">
    <BannerPicture />
    <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
      <span
        aria-hidden="true"
        className="me-banner-badge inline-flex size-16 shrink-0 items-center justify-center rounded-full sm:size-20"
      >
        {badge ?? (icon === undefined ? null : <Icon name={icon} size={34} />)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {children}
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {lead === undefined ? null : <div className="text-sm opacity-90 sm:text-base">{lead}</div>}
      </div>
      {action === undefined ? null : <div className="shrink-0">{action}</div>}
    </div>
  </section>
);

export type TileTone = 'rose' | 'amber' | 'green' | 'lavender' | 'red';

/** A number the reader checks, on a tinted tile with its icon; a link when it leads somewhere. */
export const Tile = ({
  icon,
  label,
  value,
  hint,
  tone,
  href,
  children,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly tone: TileTone;
  readonly href?: string;
  readonly children?: ReactNode;
}): ReactNode => {
  const body = (
    <div className={`me-tile me-tone-${tone} flex h-full flex-col gap-3 rounded-2xl p-4`}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="me-tile-icon inline-flex size-12 shrink-0 items-center justify-center rounded-full"
        >
          <Icon name={icon} size={24} />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-medium">{label}</span>
          <span className="me-tile-value text-2xl font-bold">{value}</span>
          {hint === undefined ? null : (
            <span className="text-sm text-muted-foreground">{hint}</span>
          )}
        </div>
      </div>
      {children}
    </div>
  );

  return href === undefined ? (
    body
  ) : (
    <a href={href} className="block h-full rounded-2xl">
      {body}
    </a>
  );
};

/** A white panel with an icon and a title, and a link to more at the end side. */
export const Panel = ({
  icon,
  title,
  more,
  actions,
  id,
  className = '',
  children,
}: {
  readonly icon?: IconName;
  readonly title: string;
  readonly more?: { readonly href: string; readonly label: string };
  readonly actions?: ReactNode;
  readonly id?: string;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactNode => (
  <section
    id={id}
    className={`me-panel flex scroll-mt-20 flex-col gap-4 rounded-2xl border border-border bg-card p-5 text-card-foreground ${className}`}
  >
    <div className="flex flex-wrap items-center gap-3">
      {icon === undefined ? null : (
        <span aria-hidden="true" className="text-primary">
          <Icon name={icon} size={24} />
        </span>
      )}
      <h2 className="flex-1 text-lg font-bold">{title}</h2>
      {actions}
      {more === undefined ? null : (
        <a
          href={more.href}
          className="flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          {more.label}
          <Icon name="arrowEnd" size={16} className="rtl:-scale-x-100" />
        </a>
      )}
    </div>
    {children}
  </section>
);

/** A quiet box saying there is nothing here yet. */
export const Empty = ({
  icon = 'info',
  children,
}: {
  readonly icon?: IconName;
  readonly children: ReactNode;
}): ReactNode => (
  <div className="me-empty flex flex-col items-center gap-2 rounded-xl px-4 py-8 text-center">
    <span aria-hidden="true" className="text-primary">
      <Icon name={icon} size={36} />
    </span>
    <p className="font-medium">{children}</p>
  </div>
);

/** A status in words and colour, with its mark. */
export type Status = 'success' | 'warning' | 'danger' | 'muted' | 'info';

const MARK: Readonly<Record<Status, IconName | undefined>> = {
  success: 'check',
  warning: 'hourglass',
  danger: 'x',
  muted: undefined,
  info: 'clock',
};

export const StatusPill = ({
  status,
  children,
}: {
  readonly status: Status;
  readonly children: ReactNode;
}): ReactNode => {
  const mark = MARK[status];

  return (
    <span
      className={`me-pill me-pill-${status} inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap`}
    >
      {mark === undefined ? null : <Icon name={mark} size={14} />}
      {children}
    </span>
  );
};
