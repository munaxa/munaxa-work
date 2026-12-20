'use client';

import { useState, type ReactNode } from 'react';

/**
 * All / Employees / Outside people / With extra permissions / Invitations on Users and roles
 * (owner test, 20 Dec 2026: a chip reloaded the whole page). The people of the page are already
 * drawn, each row naming the chips it answers to; a chip shows its rows and hides the rest at
 * once, and keeps the choice in the address so Back and a shared link still open it.
 */

const WHO = ['all', 'employees', 'outside', 'extra', 'invited'] as const;
type Who = (typeof WHO)[number];

const show = (who: Who): void => {
  const rows = document.querySelectorAll<HTMLTableRowElement>('[data-who-table] tr[data-who]');
  let shown = 0;
  rows.forEach((row) => {
    const fits = (row.dataset['who'] ?? '').split(' ').includes(who);
    row.toggleAttribute('hidden', !fits);
    if (fits) shown += 1;
  });
  const empty = document.querySelector<HTMLElement>('[data-who-table] [data-who-empty]');
  if (empty !== null) empty.hidden = shown > 0;
  const address = new URL(window.location.href);
  address.searchParams.set('who', who);
  window.history.replaceState(window.history.state, '', address);
};

export const WhoChips = ({
  label,
  labels,
  who,
}: {
  readonly label: string;
  /** Each chip's words; a function cannot be handed to the browser. */
  readonly labels: Readonly<Record<Who, string>>;
  readonly who: Who;
}): ReactNode => {
  const [current, setCurrent] = useState<Who>(who);
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {WHO.map((one) => (
        <button
          key={one}
          type="button"
          aria-pressed={one === current}
          className={`rounded-full border px-3 py-1 text-sm ${
            one === current ? 'border-[#5b1a2b] bg-[#5b1a2b] text-white' : 'border-border bg-card'
          }`}
          onClick={() => {
            setCurrent(one);
            show(one);
          }}
        >
          {labels[one]}
        </button>
      ))}
    </nav>
  );
};
