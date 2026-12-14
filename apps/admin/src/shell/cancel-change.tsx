'use client';

import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

/**
 * Cancel beside Save in a folded Change form (owner, 14 Dec 2026): puts back what the form showed
 * and folds it again, with nothing sent.
 */
export const CancelChange = ({ label }: { readonly label: string }): ReactNode => (
  <Button
    type="reset"
    size="sm"
    variant="outline"
    onClick={(event) => {
      event.currentTarget.closest('details')?.removeAttribute('open');
    }}
  >
    {label}
  </Button>
);
