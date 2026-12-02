'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@munaxa/ui';

/**
 * Signing out (H-3).
 *
 * Identity owns the session and ends it at `POST /api/auth/logout` on this same origin (the load
 * balancer routes `/api/auth/*` to Identity): it revokes the session and clears the `__Host-` cookie,
 * which this portal cannot clear itself. A `POST` rather than a link, so that a page elsewhere cannot
 * sign anybody out with an image tag, and Identity's own origin check applies to it.
 *
 * The person is sent on whatever the answer, because "you are signed out" is what they asked for and
 * Identity answers 200 even for a session it no longer knows. Where they land is the sign-in page.
 * Shared by the button and the account menu in the top bar.
 */
export const signOutTo = async (destination: string): Promise<void> => {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    });
  } finally {
    window.location.assign(destination);
  }
};

export const SignOutButton = ({
  label,
  destination,
}: {
  readonly label: string;
  readonly destination: string;
}): ReactNode => {
  const [busy, setBusy] = useState(false);

  const signOut = async (): Promise<void> => {
    setBusy(true);
    await signOutTo(destination);
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={busy}
      onClick={() => {
        void signOut();
      }}
    >
      {label}
    </Button>
  );
};
