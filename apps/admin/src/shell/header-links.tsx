import type { ReactNode } from 'react';

/**
 * The buttons at the top of a screen that start a task ("Add a person", "Leave setup"). Links, not
 * controls: each opens the page that holds the form. A screen passes only the ones the person's
 * role can do, and when none remain nothing is drawn.
 */
export interface HeaderLink {
  readonly href: string;
  readonly label: string;
  readonly primary?: boolean;
}

const PRIMARY = 'rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground';
const SECONDARY = 'rounded-md border border-border px-3 py-2 text-sm font-medium';

export const HeaderLinks = ({
  links,
}: {
  readonly links: readonly (HeaderLink | false)[];
}): ReactNode => {
  const shown = links.filter((link): link is HeaderLink => link !== false);
  if (shown.length === 0) return undefined;
  return (
    <div className="flex flex-wrap gap-2">
      {shown.map((link) => (
        <a key={link.href} href={link.href} className={link.primary === true ? PRIMARY : SECONDARY}>
          {link.label}
        </a>
      ))}
    </div>
  );
};
