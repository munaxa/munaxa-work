'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Combobox } from '@munaxa/ui';

/**
 * One filter of the Employees list. The list that opens is the platform's own styled panel, with a
 * search box, in both colour schemes (owner, 10 Dec 2026: the browser's plain dropdown list looked
 * out of place when it opened). The choice travels with the list's GET form through a hidden input
 * under the same name, and choosing sends the form at once.
 */
export const FilterSelect = ({
  name,
  label,
  allLabel,
  value,
  options,
  icon,
  searchLabel,
  emptyLabel,
}: {
  readonly name: string;
  readonly label: string;
  readonly allLabel: string;
  readonly value: string | undefined;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly icon: ReactNode;
  readonly searchLabel: string;
  readonly emptyLabel: string;
}): ReactNode => {
  const [chosen, setChosen] = useState(value ?? '');
  const [sent, setSent] = useState(value ?? '');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (chosen === sent) return;
    setSent(chosen);
    input.current?.form?.requestSubmit();
  }, [chosen, sent]);

  return (
    <div className="work-filter flex h-12 min-w-56 flex-1 items-center gap-2 rounded-xl border border-border bg-card ps-3 shadow-xs sm:flex-none">
      <span aria-hidden="true" className="shrink-0 text-muted-foreground">
        {icon}
      </span>
      <Combobox
        aria-label={label}
        className="min-w-0 flex-1"
        options={[{ value: '', label: allLabel }, ...options]}
        value={chosen}
        onChange={setChosen}
        labels={{ placeholder: allLabel, searchPlaceholder: searchLabel, empty: emptyLabel }}
      />
      <input ref={input} type="hidden" name={name} value={chosen} />
    </div>
  );
};
