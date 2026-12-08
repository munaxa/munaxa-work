'use client';

import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

/**
 * Prints the part of the page marked `data-printable`, which the browser can also save as a PDF
 * (payroll item A7, 8 Dec 2026). The browser lays out the Arabic text, right to left and with its
 * letters joined, which a PDF library would need its own Arabic fonts and shaping to do. The menus
 * and this button are left out of the printout by the `@media print` rules in `globals.css`.
 */
export const PrintButton = ({ label }: { readonly label: string }): ReactNode => (
  <Button type="button" variant="outline" size="sm" data-print-hide onClick={() => window.print()}>
    {label}
  </Button>
);
