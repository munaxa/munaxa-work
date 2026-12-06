'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * "On this page" (6 Dec 2026 menu): on a screen that stacks many sections in one column — Career
 * and Learning had sixteen, Workflow fourteen, Performance eleven, Salaries ten — a bar under the
 * page's title names every section and jumps to it, and stays in view while the page scrolls.
 *
 * It reads the page as drawn rather than a list kept beside each screen: the sections are the
 * page's own second-level headings, in their own words and language, so a section added to a screen
 * appears here without anybody remembering to. A screen with fewer than `SHOWN_FROM` sections gets
 * no bar, because a short page needs none. Each section is given an `id` when it has none, so
 * `#section` addresses work and the browser's own scrolling does the rest.
 */

const SHOWN_FROM = 5;

/** Home is a dashboard of cards to glance at, not a long page to move through. */
const NEVER_ON = new Set(['/']);

/** A heading's own words, without a count or a badge drawn inside it. */
const wordsOf = (heading: HTMLElement): string => {
  const own = [...heading.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? '')
    .join(' ')
    .trim();
  return own === '' ? (heading.textContent ?? '').trim() : own;
};

interface Entry {
  readonly id: string;
  readonly label: string;
}

const slug = (text: string, index: number): string =>
  `section-${String(index + 1)}-${text
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '')}`;

/** The block a heading names: its card when it sits in one, else the heading itself. */
const blockOf = (heading: HTMLElement, page: HTMLElement): HTMLElement => {
  const block = heading.closest<HTMLElement>('section, .rounded-xl, .rounded-2xl');
  return block !== null && block !== page && page.contains(block) ? block : heading;
};

const sectionsOf = (page: HTMLElement): Entry[] =>
  [...page.querySelectorAll<HTMLElement>('h2')]
    .filter((heading) => heading.closest('nav, dialog, [role="dialog"], details') === null)
    // A page's small-print footnotes ("what this screen does not cover") are not a section.
    .filter((heading) => Number.parseFloat(window.getComputedStyle(heading).fontSize) >= 15)
    .map((heading, index) => {
      const block = blockOf(heading, page);
      const label = wordsOf(heading);
      if (block.id === '') block.id = slug(label, index);
      block.classList.add('scroll-mt-24');
      return { id: block.id, label };
    })
    .filter((entry) => entry.label !== '');

/** Where the bar goes: straight after the page's title block. */
const hostFor = (page: HTMLElement): HTMLElement | undefined => {
  const header = page.querySelector('header') ?? page.querySelector('h1');
  if (header === null) return undefined;
  const existing = page.querySelector<HTMLElement>('[data-on-this-page]');
  if (existing !== null) return existing;
  const host = document.createElement('div');
  host.dataset['onThisPage'] = '';
  host.className = 'work-on-this-page';
  header.after(host);
  return host;
};

export const OnThisPage = ({
  pathname,
  label,
}: {
  readonly pathname: string;
  readonly label: string;
}): ReactNode => {
  const [found, setFound] = useState<{ host: HTMLElement; entries: Entry[] } | undefined>();
  const [current, setCurrent] = useState<string | undefined>(undefined);

  useEffect(() => {
    const page = document.querySelector<HTMLElement>('.work-page');
    if (page === null || NEVER_ON.has(pathname)) {
      setFound(undefined);
      return undefined;
    }
    const entries = sectionsOf(page);
    const host = entries.length < SHOWN_FROM ? undefined : hostFor(page);
    setFound(host === undefined ? undefined : { host, entries });
    if (host === undefined) return undefined;
    const watcher = new IntersectionObserver(
      (seen) => {
        const first = seen.find((each) => each.isIntersecting);
        if (first !== undefined) setCurrent(first.target.id);
      },
      { rootMargin: '-20% 0px -70% 0px' },
    );
    for (const entry of entries) {
      const element = document.getElementById(entry.id);
      if (element !== null) watcher.observe(element);
    }
    return () => {
      watcher.disconnect();
    };
  }, [pathname]);

  if (found === undefined) return null;
  return createPortal(
    <nav aria-label={label} className="work-on-this-page-bar">
      <span className="work-on-this-page-label">{label}</span>
      {found.entries.map((entry) => (
        <a
          key={entry.id}
          href={`#${entry.id}`}
          aria-current={entry.id === current ? 'location' : undefined}
        >
          {entry.label}
        </a>
      ))}
    </nav>,
    found.host,
  );
};
