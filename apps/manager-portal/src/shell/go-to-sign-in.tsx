'use client';

import { useEffect, type ReactNode } from 'react';

const GUARD_KEY = 'munaxa.work.portal.signInRedirectAt';
const GUARD_MS = 60_000;

/**
 * Takes a signed-out reader straight to sign-in (owner test 20 Dec 2026), at most once a minute
 * per tab so a sign-in service that sends the browser straight back cannot start a loop: the
 * second time round the message and its button stay on screen.
 */
export const GoToSignIn = ({
  href,
  children,
}: {
  readonly href: string;
  readonly children: ReactNode;
}): ReactNode => {
  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(GUARD_KEY);
      const now = Date.now();
      if (stored !== null && now - Number(stored) <= GUARD_MS) return;
      window.sessionStorage.setItem(GUARD_KEY, String(now));
    } catch {
      return;
    }
    window.location.replace(href);
  }, [href]);

  return children;
};
