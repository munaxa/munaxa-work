import type { ReactNode } from 'react';

import { UiIcon, type UiIconName } from './ui-icons';

/**
 * The building blocks of the redesigned admin pages (owner mockups, 10 Dec 2026), the same look as
 * the employee website of that day: the maroon banner with the owner's own Petra picture, the
 * tinted number tiles, and the white panels with an icon and a title.
 */

/**
 * The banner's picture: Petra, the owner's own image (he confirmed it is his, 10 Dec 2026), on the
 * end side, fading into the maroon so the title stays readable in either direction.
 */
const BannerPicture = (): ReactNode => (
  <img
    src="/images/petra-banner.jpg"
    alt=""
    aria-hidden="true"
    loading="eager"
    decoding="async"
    className="work-banner-picture pointer-events-none absolute inset-y-0 end-0 h-full w-[68%] object-cover"
  />
);

/** A page's banner: its icon in a white circle, its title and one line about it. */
export const PageBanner = ({
  icon,
  title,
  lead,
}: {
  readonly icon: UiIconName;
  readonly title: string;
  readonly lead?: ReactNode;
}): ReactNode => (
  <section className="work-banner relative overflow-hidden rounded-2xl px-5 py-5 sm:px-7 sm:py-6">
    <BannerPicture />
    <div className="relative flex items-center gap-4">
      <span
        aria-hidden="true"
        className="work-banner-badge inline-flex size-16 shrink-0 items-center justify-center rounded-full sm:size-20"
      >
        <UiIcon name={icon} size={34} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{title}</h1>
        {lead === undefined ? null : <p className="text-sm opacity-90 sm:text-base">{lead}</p>}
      </div>
    </div>
  </section>
);

/** A page's heading without a banner: its icon on a tinted square, its title and one line. */
export const PageHeading = ({
  icon,
  title,
  lead,
  actions,
}: {
  readonly icon: UiIconName;
  readonly title: string;
  readonly lead?: string;
  readonly actions?: ReactNode;
}): ReactNode => (
  <header className="flex flex-wrap items-center gap-4">
    <span
      aria-hidden="true"
      className="work-tone-rose inline-flex size-16 shrink-0 items-center justify-center rounded-2xl text-[var(--work-ink)]"
    >
      <UiIcon name={icon} size={32} />
    </span>
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <h1 className="font-display text-3xl font-bold tracking-tight">{title}</h1>
      {lead === undefined ? null : <p className="text-muted-foreground">{lead}</p>}
    </div>
    {actions === undefined ? null : (
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    )}
  </header>
);

export type TileTone = 'rose' | 'amber' | 'green' | 'lavender' | 'red';

/** A number the reader checks, on a tinted tile with its icon; a link when it leads somewhere. */
export const Tile = ({
  icon,
  label,
  value,
  tone,
  href,
}: {
  readonly icon: UiIconName;
  readonly label: string;
  readonly value: ReactNode;
  readonly tone: TileTone;
  readonly href?: string;
}): ReactNode => {
  const body = (
    <div
      className={`work-tile work-tone-${tone} flex h-full items-center gap-4 rounded-2xl px-5 py-5`}
    >
      <span
        aria-hidden="true"
        className="work-tile-icon inline-flex size-14 shrink-0 items-center justify-center rounded-full"
      >
        <UiIcon name={icon} size={28} />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="font-semibold">{label}</span>
        <span className="work-tile-value font-display text-3xl font-bold tabular-nums">
          {value}
        </span>
      </div>
    </div>
  );
  return href === undefined ? (
    body
  ) : (
    <a href={href} className="work-lift block h-full rounded-2xl">
      {body}
    </a>
  );
};

/** A white panel with an icon and a title, and anything else the heading carries. */
export const Panel = ({
  icon,
  title,
  actions,
  className = '',
  children,
}: {
  readonly icon?: UiIconName;
  readonly title?: string;
  readonly actions?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactNode => (
  <section
    className={`work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 text-card-foreground ${className}`}
  >
    {title === undefined ? null : (
      <div className="flex flex-wrap items-center gap-3">
        {icon === undefined ? null : (
          <span aria-hidden="true" className="text-primary">
            <UiIcon name={icon} size={26} />
          </span>
        )}
        <h2 className="font-display flex-1 text-lg font-bold">{title}</h2>
        {actions}
      </div>
    )}
    {children}
  </section>
);

/** The quiet middle of a panel with nothing in it yet. */
export const EmptyState = ({
  icon = 'clipboardCheck',
  title,
  lead,
}: {
  readonly icon?: UiIconName;
  readonly title: string;
  readonly lead?: string;
}): ReactNode => (
  <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
    <span
      aria-hidden="true"
      className="work-empty-mark inline-flex size-20 items-center justify-center rounded-2xl"
    >
      <UiIcon name={icon} size={40} />
    </span>
    <p className="font-display text-lg font-bold text-primary">{title}</p>
    {lead === undefined ? null : <p className="text-sm text-muted-foreground">{lead}</p>}
  </div>
);

/** A short list of facts about a screen, each with a brand dot. */
export const NoteList = ({ items }: { readonly items: readonly string[] }): ReactNode => (
  <ul className="flex flex-col gap-1.5 text-sm">
    {items.map((item) => (
      <li key={item} className="flex items-start gap-2.5">
        <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
        <span>{item}</span>
      </li>
    ))}
  </ul>
);

export type PillTone = 'success' | 'warning' | 'danger' | 'muted';

/** A status in words and colour. */
export const StatusPill = ({
  tone,
  children,
}: {
  readonly tone: PillTone;
  readonly children: ReactNode;
}): ReactNode => (
  <span
    className={`work-pill-${tone} inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap`}
  >
    {children}
  </span>
);
