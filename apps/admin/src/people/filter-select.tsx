'use client';

import type { ReactNode } from 'react';

/**
 * One filter of the Employees list: a plain select in the list's GET form, which sends the form as
 * soon as a choice is made. Without script the form's own button sends it, so the filter still
 * works.
 */
export const FilterSelect = ({
  name,
  label,
  allLabel,
  value,
  options,
  icon,
}: {
  readonly name: string;
  readonly label: string;
  readonly allLabel: string;
  readonly value: string | undefined;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly icon: ReactNode;
}): ReactNode => (
  <label className="relative flex h-12 min-w-48 flex-1 items-center gap-2 rounded-xl border border-border bg-card px-3 shadow-xs focus-within:ring-2 focus-within:ring-ring sm:flex-none">
    <span aria-hidden="true" className="shrink-0 text-muted-foreground">
      {icon}
    </span>
    <span className="sr-only">{label}</span>
    <select
      name={name}
      defaultValue={value ?? ''}
      onChange={(event) => {
        event.currentTarget.form?.requestSubmit();
      }}
      className="h-full w-full cursor-pointer appearance-none bg-transparent pe-6 text-sm font-medium focus:outline-none"
    >
      <option value="">{allLabel}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="pointer-events-none absolute end-3 size-4 text-muted-foreground"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  </label>
);
