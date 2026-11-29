'use client';

import { useEffect, type ReactNode } from 'react';

import { refreshAndReturn } from './session';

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
    void refreshAndReturn(
      { returnTo, signInUrl },
      {
        fetch: (input, init) => window.fetch(input, init),
        replace: (url) => {
          window.location.replace(url);
        },
      },
    );
  }, [returnTo, signInUrl]);

  return (
    <p role="status" className="text-sm opacity-80">
      {message}
    </p>
  );
};
