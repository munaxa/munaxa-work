'use client';

import type { ReactNode } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@munaxa/ui';

import { navIcon } from './nav-icons';

/**
 * The top bar's **New** button (6 Dec 2026 menu): hire someone, give a person a job, ask for leave on
 * someone's behalf, run payroll, add a clock-in area or a leave type, from any screen. Each entry is
 * a link to the screen that already does it, inside the platform's menu (keyboard, focus and Escape
 * are the platform's), and the list is already filtered to what the person may start.
 */

export interface NewMenuEntry {
  readonly key: string;
  readonly href: string;
  readonly label: string;
  readonly hint: string;
  readonly icon: string;
}

export const NewMenu = ({
  label,
  entries,
}: {
  readonly label: string;
  readonly entries: readonly NewMenuEntry[];
}): ReactNode =>
  entries.length === 0 ? null : (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="work-new inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span aria-hidden="true" className="[&_svg]:size-4">
            {navIcon('plus')}
          </span>
          {label}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-1.5">
        {entries.map((entry) => (
          <DropdownMenuItem key={entry.key} asChild>
            <a href={entry.href} className="flex items-start gap-3 rounded-lg px-2.5 py-2">
              <span
                aria-hidden="true"
                className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"
              >
                {navIcon(entry.icon)}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium text-foreground">{entry.label}</span>
                <span className="text-xs text-muted-foreground">{entry.hint}</span>
              </span>
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
