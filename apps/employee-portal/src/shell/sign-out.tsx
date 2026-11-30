'use client';

import { Button } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { IDENTITY_LOGOUT_PATH } from './session';

/**
 * Sign-out, as Identity defines it: a same-origin POST that revokes the session, then home.
 * A button rather than a link, so a crafted link cannot sign anybody out.
 */
export const SignOut = ({
  label,
  home,
}: {
  readonly label: string;
  readonly home: string;
}): ReactNode => (
  <Button
    variant="ghost"
    onClick={() => {
      void window
        .fetch(IDENTITY_LOGOUT_PATH, { method: 'POST', credentials: 'same-origin' })
        .finally(() => {
          window.location.replace(home);
        });
    }}
  >
    {label}
  </Button>
);
