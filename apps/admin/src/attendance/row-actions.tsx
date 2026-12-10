import type { ReactNode } from 'react';

import { UiIcon } from '../shell/ui-icons';

/**
 * The buttons at the end of every list row and above every list (owner mockups, 10 Dec 2026): the
 * row's main button, its ⋮ menu, and the filled button that opens a form.
 */

/** The row's ⋮ menu. */
export const RowMenu = ({
  label,
  links,
}: {
  readonly label: string;
  readonly links: readonly { readonly href: string; readonly label: string }[];
}): ReactNode => (
  <details className="relative inline-block">
    <summary
      aria-label={label}
      className="flex size-9 cursor-pointer list-none items-center justify-center rounded-lg border border-border bg-card hover:bg-muted"
    >
      <UiIcon name="more" size={18} />
    </summary>
    <ul className="absolute end-0 z-10 mt-1 flex min-w-48 flex-col rounded-xl border border-border bg-card p-1 text-sm shadow-lg">
      {links.map((link) => (
        <li key={link.href}>
          <a href={link.href} className="block rounded-lg px-3 py-2 hover:bg-muted">
            {link.label}
          </a>
        </li>
      ))}
    </ul>
  </details>
);

/** The row's main button: filled when something waits for the reader, outlined otherwise. */
export const RowButton = ({
  href,
  label,
  strong,
}: {
  readonly href: string;
  readonly label: string;
  readonly strong: boolean;
}): ReactNode => (
  <a
    href={href}
    className={`inline-flex h-9 items-center rounded-lg px-4 text-sm font-semibold whitespace-nowrap ${
      strong
        ? 'bg-primary text-primary-foreground hover:bg-primary/90'
        : 'border border-primary/40 bg-card text-primary hover:bg-primary/5'
    }`}
  >
    {label}
  </a>
);

/** The row's main button and its ⋮ menu, at the end of every list row. */
export const RowActions = ({
  href,
  label,
  strong,
  menuLabel,
  links,
}: {
  readonly href: string;
  readonly label: string;
  readonly strong: boolean;
  readonly menuLabel: string;
  readonly links: readonly { readonly href: string; readonly label: string }[];
}): ReactNode => (
  <td className="px-3 py-3">
    <span className="flex items-center justify-end gap-2">
      <RowButton href={href} label={label} strong={strong} />
      <RowMenu label={menuLabel} links={links} />
    </span>
  </td>
);

/** A filled button that opens a form. */
export const NewButton = ({
  href,
  label,
}: {
  readonly href: string;
  readonly label: string;
}): ReactNode => (
  <a
    href={href}
    className="inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold whitespace-nowrap text-primary-foreground hover:bg-primary/90"
  >
    <UiIcon name="plus" size={18} />
    {label}
  </a>
);
