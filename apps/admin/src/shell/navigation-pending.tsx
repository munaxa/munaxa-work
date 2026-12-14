'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * Something on screen the moment a tab or link is pressed (2026-12-13 speed audit, item 10).
 *
 * Every admin page is built on the server, which takes about a second, and until it arrives the
 * old page stayed exactly as it was: the press looked ignored. A `loading.tsx` skeleton is not
 * the answer here: under Next 15.5 one above a page that saves something swallows the save's
 * redirect (loading-boundaries.test.ts), and most admin pages save something.
 *
 * So the shell watches link presses itself. A press on a link to another admin page starts a thin
 * bar along the top and fades the current page; both stop when the address changes, which is the
 * new page arriving. Nothing here suspends, so a form's redirect is untouched.
 */

/** Gives up after this long, so a link that never changes the address cannot leave the bar on. */
export const PENDING_GIVE_UP_MS = 15_000;

/** The parts of a click that decide whether it is an in-app page change. */
export interface PressedLink {
  readonly href: string | null;
  readonly target: string | null;
  readonly download: boolean;
  readonly button: number;
  readonly modified: boolean;
  readonly defaultPrevented: boolean;
}

/**
 * Whether a press opens another admin page in this tab. Not: a new tab or window, a download, a
 * file or an API answer, another site, or a jump within the same page.
 */
/** A plain left press in this tab, not cancelled by the link's own handler. */
const isPlainPress = (link: PressedLink): boolean =>
  !link.defaultPrevented && link.button === 0 && !link.modified && !link.download;

const opensHere = (target: string | null): boolean =>
  target === null || target === '' || target === '_self';

const parsed = (href: string | null, current: URL): URL | undefined => {
  if (href === null || href === '') return undefined;
  try {
    return new URL(href, current);
  } catch {
    return undefined;
  }
};

/** An admin page: this site, not an API answer, not a file. */
const isAdminPage = (next: URL, current: URL): boolean =>
  next.origin === current.origin &&
  !next.pathname.startsWith('/api/') &&
  !/\.[a-z0-9]{2,5}$/i.test(next.pathname);

/**
 * Whether a press opens another admin page in this tab. Not: a new tab or window, a download, a
 * file or an API answer, another site, or a jump within the same page.
 */
export const startsNavigation = (link: PressedLink, current: URL): boolean => {
  if (!isPlainPress(link) || !opensHere(link.target)) return false;
  const next = parsed(link.href, current);
  if (next === undefined || !isAdminPage(next, current)) return false;
  return next.pathname !== current.pathname || next.search !== current.search;
};

/**
 * True from a page-changing press until `where` (the shell's pathname and query) changes.
 */
export const useNavigationPending = (where: string): boolean => {
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setPending(false);
  }, [where]);

  useEffect(() => {
    const onClick = (event: MouseEvent): void => {
      const anchor = event.target instanceof Element ? event.target.closest('a') : null;

      if (anchor === null) return;

      const pressed: PressedLink = {
        href: anchor.getAttribute('href'),
        target: anchor.getAttribute('target'),
        download: anchor.hasAttribute('download'),
        button: event.button,
        modified: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
        defaultPrevented: event.defaultPrevented,
      };

      if (startsNavigation(pressed, new URL(window.location.href))) setPending(true);
    };

    const onBack = (): void => setPending(false);

    // Bubble phase, so a link whose own handler cancels the press is seen as cancelled.
    document.addEventListener('click', onClick);
    window.addEventListener('popstate', onBack);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('popstate', onBack);
    };
  }, []);

  useEffect(() => {
    if (!pending) return undefined;

    const timer = window.setTimeout(() => setPending(false), PENDING_GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  return pending;
};

/** The current page while the next one is on its way: faded after a short pause, not hidden. */
export const PENDING_PAGE_STYLE: CSSProperties = {
  opacity: 0.55,
  transition: 'opacity 150ms ease 120ms',
};

/** The thin moving bar along the top of the window. */
export const NavigationProgress = ({
  active,
  label,
}: {
  readonly active: boolean;
  readonly label: string;
}): ReactNode =>
  active ? (
    <div
      role="progressbar"
      aria-label={label}
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] overflow-hidden"
    >
      <style>{`@keyframes work-nav-progress{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}@media (prefers-reduced-motion:reduce){.work-nav-progress{animation:none!important;width:100%!important;opacity:.6}}`}</style>
      <div
        className="work-nav-progress h-full w-1/3 bg-primary"
        style={{ animation: 'work-nav-progress 1s ease-in-out infinite' }}
      />
    </div>
  ) : null;

/**
 * The page area of the shell: the bar, and the current page faded while the next is on its way.
 * `where` is the shell's pathname and query; `pageKey` remounts the page on a new pathname.
 */
export const PendingPage = ({
  where,
  pageKey,
  label,
  children,
}: {
  readonly where: string;
  readonly pageKey: string;
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode => {
  const navigating = useNavigationPending(where);

  return (
    <>
      <NavigationProgress active={navigating} label={label} />
      <div
        key={pageKey}
        className="work-page"
        aria-busy={navigating || undefined}
        style={navigating ? PENDING_PAGE_STYLE : undefined}
      >
        {children}
      </div>
    </>
  );
};
