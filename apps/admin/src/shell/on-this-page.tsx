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

/**
 * Home is a dashboard of cards to glance at, not a long page to move through. A person's own page
 * shows every section at once beside their profile card (owner, 16 Dec 2026: "no need for the
 * upper menu bar").
 */
const NEVER_ON = (pathname: string): boolean =>
  pathname === '/' || /^\/people\/[0-9a-fA-F-]{36}\/?$/u.test(pathname);

/**
 * Screens where the bar is a row of buttons that each show one section, with the others hidden,
 * instead of links that scroll (owner, 7 Dec 2026, on Leave: "when I press a button show the related
 * part, not a scroll page"). Whatever sits outside the sections, such as the count tiles, stays.
 */
const AS_TABS = (pathname: string): boolean =>
  pathname === '/leave' || pathname.startsWith('/leave/');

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

/** Whether an enclosing `section` of the page already has a heading of its own before this one. */
const insideAnotherSection = (heading: HTMLElement, page: HTMLElement): boolean => {
  let parent = heading.parentElement?.closest('section') ?? null;
  while (parent !== null && parent !== page && page.contains(parent)) {
    const first = parent.querySelector('h2');
    if (first !== null && first !== heading) return true;
    parent = parent.parentElement?.closest('section') ?? null;
  }
  return false;
};

const sectionsOf = (page: HTMLElement): Entry[] =>
  [...page.querySelectorAll<HTMLElement>('h2')]
    .filter((heading) => heading.closest('nav, dialog, [role="dialog"], details') === null)
    // A page's small-print footnotes ("what this screen does not cover") are not a section.
    .filter((heading) => Number.parseFloat(window.getComputedStyle(heading).fontSize) >= 15)
    // A form's own title inside a section ("Days a year by years of service", once per leave type
    // under "Yearly leave days") belongs to that section, not beside it (owner, 7 Dec 2026).
    .filter((heading) => !insideAnotherSection(heading, page))
    .map((heading, index) => {
      const block = blockOf(heading, page);
      const label = wordsOf(heading);
      if (block.id === '') block.id = slug(label, index);
      block.classList.add('scroll-mt-24');
      return { id: block.id, label };
    })
    .filter((entry) => entry.label !== '');

/**
 * Where the bar goes: straight after the page's own tabs when it has them (owner, 17 Dec 2026: the
 * page tabs sit above the section buttons, not below), else straight after its title block.
 */
const hostFor = (page: HTMLElement): HTMLElement | undefined => {
  const header =
    page.querySelector('[data-page-tabs]') ??
    page.querySelector('header') ??
    page.querySelector('h1');
  if (header === null) return undefined;
  const existing = page.querySelector<HTMLElement>('[data-on-this-page]');
  if (existing !== null) return existing;
  const host = document.createElement('div');
  host.dataset['onThisPage'] = '';
  host.className = 'work-on-this-page';
  header.after(host);
  return host;
};

interface Found {
  readonly host: HTMLElement;
  readonly entries: Entry[];
}

/** Finds the page's sections and the bar's place; nothing on a short page or on Home. */
const findSections = (pathname: string): Found | undefined => {
  const page = document.querySelector<HTMLElement>('.work-page');
  if (page === null || NEVER_ON(pathname)) return undefined;
  const entries = sectionsOf(page);
  const host = entries.length < SHOWN_FROM ? undefined : hostFor(page);
  return host === undefined ? undefined : { host, entries };
};

/** As links: marks the section in view while the page scrolls. */
const watchInView = (entries: readonly Entry[], show: (id: string) => void): (() => void) => {
  const watcher = new IntersectionObserver(
    (seen) => {
      const first = seen.find((each) => each.isIntersecting);
      if (first !== undefined) show(first.target.id);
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
};

/** As buttons: shows only the chosen section; puts every section back when the page changes. */
const showOnly = (entries: readonly Entry[], current: string): (() => void) => {
  const blocks = entries
    .map((entry) => document.getElementById(entry.id))
    .filter((element): element is HTMLElement => element !== null);
  const chosen = document.getElementById(current);
  for (const block of blocks) {
    // A section that holds the chosen one stays shown, or the chosen one would be hidden with it.
    block.hidden = block !== chosen && !(chosen !== null && block.contains(chosen));
  }
  return () => {
    for (const block of blocks) block.hidden = false;
  };
};

const SectionButtons = ({
  label,
  entries,
  current,
  choose,
}: {
  readonly label: string;
  readonly entries: readonly Entry[];
  readonly current: string | undefined;
  readonly choose: (id: string) => void;
}): ReactNode => (
  <nav aria-label={label} className="work-on-this-page-bar work-section-tabs">
    {entries.map((entry) => (
      <button
        key={entry.id}
        type="button"
        aria-pressed={entry.id === current}
        onClick={() => {
          choose(entry.id);
          window.history.replaceState(null, '', `#${entry.id}`);
        }}
      >
        {entry.label}
      </button>
    ))}
  </nav>
);

const SectionLinks = ({
  label,
  entries,
  current,
}: {
  readonly label: string;
  readonly entries: readonly Entry[];
  readonly current: string | undefined;
}): ReactNode => (
  <nav aria-label={label} className="work-on-this-page-bar">
    <span className="work-on-this-page-label">{label}</span>
    {entries.map((entry) => (
      <a
        key={entry.id}
        href={`#${entry.id}`}
        aria-current={entry.id === current ? 'location' : undefined}
      >
        {entry.label}
      </a>
    ))}
  </nav>
);

export const OnThisPage = ({
  pathname,
  label,
}: {
  readonly pathname: string;
  readonly label: string;
}): ReactNode => {
  const [found, setFound] = useState<Found | undefined>();
  const [current, setCurrent] = useState<string | undefined>(undefined);
  const tabs = AS_TABS(pathname);

  useEffect(() => {
    const sections = findSections(pathname);
    setFound(sections);
    if (sections === undefined) return undefined;
    if (!tabs) return watchInView(sections.entries, setCurrent);
    // The section the address names, else the first.
    const named = window.location.hash.slice(1);
    setCurrent(
      sections.entries.some((entry) => entry.id === named) ? named : sections.entries[0]?.id,
    );
    return undefined;
  }, [pathname, tabs]);

  useEffect(() => {
    if (!tabs || found === undefined || current === undefined) return undefined;
    return showOnly(found.entries, current);
  }, [tabs, found, current]);

  if (found === undefined) return null;
  return createPortal(
    tabs ? (
      <SectionButtons label={label} entries={found.entries} current={current} choose={setCurrent} />
    ) : (
      <SectionLinks label={label} entries={found.entries} current={current} />
    ),
    found.host,
  );
};
