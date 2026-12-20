'use client';

import { useEffect, type ReactNode } from 'react';

/** How long after one automatic trip to sign-in this browser tab shows the link instead. */
export const SIGN_IN_GUARD_MS = 60_000;

const GUARD_KEY = 'munaxa.work.signInRedirectAt';

/**
 * Where sign-in should send the person back to: the page they are on.
 *
 * Pure so it can be tested. The return path is the page's own path, which the sign-in service
 * checks again (`safeReturnTo`), so nothing here can be turned into an open redirect.
 */
export const signInHref = (destination: string, pathname: string, search: string): string => {
  const separator = destination.includes('?') ? '&' : '?';
  return `${destination}${separator}returnTo=${encodeURIComponent(`${pathname}${search}`)}`;
};

/** Whether this tab may go to sign-in by itself now, given when it last did. */
export const mayRedirect = (lastAt: number | undefined, nowMs: number): boolean =>
  lastAt === undefined || !Number.isFinite(lastAt) || nowMs - lastAt > SIGN_IN_GUARD_MS;

/**
 * Takes a signed-out person straight to the sign-in page (owner test 20 Dec 2026: opening the
 * website the next day showed a blurred page and a "You're signed out" card instead of sign-in).
 *
 * Once a minute at most per tab, so a sign-in service that sends the browser straight back cannot
 * start a loop: the second time round the card and its link stay on screen. Renders the link the
 * server rendered as children, so a browser without JavaScript still has it.
 */
export const GoToSignIn = ({
  destination,
  children,
}: {
  readonly destination: string;
  readonly children: ReactNode;
}): ReactNode => {
  useEffect(() => {
    let lastAt: number | undefined;
    try {
      const stored = window.sessionStorage.getItem(GUARD_KEY);
      lastAt = stored === null ? undefined : Number(stored);
    } catch {
      lastAt = undefined;
    }
    const now = Date.now();
    if (!mayRedirect(lastAt, now)) return;
    try {
      window.sessionStorage.setItem(GUARD_KEY, String(now));
    } catch {
      // Without storage there is no loop guard, so stay on the card and its link.
      return;
    }
    window.location.replace(
      signInHref(destination, window.location.pathname, window.location.search),
    );
  }, [destination]);

  return children;
};
