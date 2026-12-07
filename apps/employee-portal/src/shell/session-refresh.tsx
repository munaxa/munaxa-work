'use client';

import { useEffect, type ReactNode } from 'react';

import { refreshAndReturn } from './session';
import { exclusively, lastRenewed, remember } from './refresh-lock';

/** Renews the session in the browser, where Identity's refresh cookie is, then goes back. */
export const SessionRefresh = ({
  returnTo,
  signInUrl,
  message,
}: {
  readonly returnTo: string;
  readonly signInUrl: string | undefined;
  readonly message: string;
}): ReactNode => {
  useEffect(() => {
    // A renewal by another tab while this one waited for the lock already set fresh cookies, and a
    // second refresh of the same token would look like reuse: then just go back.
    const before = lastRenewed(0);
    void exclusively(async () => {
      if (lastRenewed(0) > before) {
        window.location.replace(returnTo);
        return;
      }
      const outcome = await refreshAndReturn(
        { returnTo, signInUrl },
        {
          fetch: (input, init) => window.fetch(input, init),
          replace: (url) => {
            window.location.replace(url);
          },
        },
      );
      if (outcome === 'refreshed') remember(Date.now());
    });
  }, [returnTo, signInUrl]);

  return (
    <p role="status" className="text-sm opacity-80">
      {message}
    </p>
  );
};
