'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

/**
 * What the rail's folders and groups share (6 and 10 Dec 2026): the row classes, the chevron, and
 * the folders a person opened, remembered in this browser.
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

export const ROW =
  'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
export const IDLE = 'text-muted-foreground hover:bg-muted hover:text-foreground';
export const CURRENT = 'bg-primary font-medium text-primary-foreground';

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
/** The mark of a folder or group closed by hand although it holds the current screen. */
const SHUT = '!';

/**
 * Whether a folder or group is open. The one holding the current screen opens by itself when the
 * reader arrives, and its chevron still closes it (owner test 31 Dec 2026: "the tabs not always
 * collapse"): once the menu stayed on screen between screens, a group that could never be closed
 * stayed open for good.
 */
export const isOpenIn = (open: ReadonlySet<string>, key: string, holdsCurrent: boolean): boolean =>
  holdsCurrent ? !open.has(`${SHUT}${key}`) : open.has(key);

export const useOpenFolders = (): readonly [
  ReadonlySet<string>,
  (key: string, open: boolean) => void,
] => {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const pathname = usePathname();
  useEffect(() => {
    setOpen(new Set(readRemembered()));
  }, []);
  // A new screen opens the group holding it again, even one closed by hand on the last screen.
  useEffect(() => {
    setOpen((was) => new Set([...was].filter((key) => !key.startsWith(SHUT))));
  }, [pathname]);
  const toggle = (key: string, next: boolean): void => {
    setOpen((was) => {
      const now = new Set(was);
      if (next) {
        now.add(key);
        now.delete(`${SHUT}${key}`);
      } else {
        now.delete(key);
        now.add(`${SHUT}${key}`);
      }
      try {
        const remembered = [...now].filter((entry) => !entry.startsWith(SHUT));
        window.localStorage.setItem(REMEMBERED, JSON.stringify(remembered));
      } catch {
        // A private window may refuse storage; the rail still works, it only forgets.
      }
      return now;
    });
  };
  return [open, toggle];
};

export const Chevron = ({ open }: { readonly open: boolean }): ReactNode => (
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
