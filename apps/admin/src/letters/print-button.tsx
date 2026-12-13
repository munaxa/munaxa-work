'use client';

import type { ReactNode } from 'react';

/** Prints the open letter; the browser's print dialog also saves it as a PDF. */
export const PrintButton = ({ label }: { readonly label: string }): ReactNode => (
  <button
    type="button"
    onClick={() => {
      window.print();
    }}
    className="inline-flex items-center rounded-md bg-[#5b1a2b] px-4 py-2 text-sm font-medium text-white hover:bg-[#3b0d22] print:hidden"
  >
    {label}
  </button>
);
