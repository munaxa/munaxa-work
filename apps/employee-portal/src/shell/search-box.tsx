'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';

import { Icon } from './icons';

/** One place the search can open: a page, an entry under a page, or an announcement. */
export interface SearchEntry {
  readonly label: string;
  readonly href: string;
  /** Where it is, shown under the label (the page an entry belongs to). */
  readonly hint?: string;
}

const MAX_SHOWN = 8;

/** Lower case without Arabic short vowels, so "إجازة" also finds "اجازة". */
const folded = (text: string): string =>
  text
    .toLocaleLowerCase()
    .normalize('NFKD')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

export const matchesOf = (
  entries: readonly SearchEntry[],
  query: string,
): readonly SearchEntry[] => {
  const words = folded(query).split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return entries.slice(0, MAX_SHOWN);
  }

  return entries
    .filter((entry) => {
      const text = folded(`${entry.label} ${entry.hint ?? ''}`);

      return words.every((word) => text.includes(word));
    })
    .slice(0, MAX_SHOWN);
};

const go = (entry: SearchEntry | undefined): void => {
  if (entry !== undefined) {
    window.location.assign(entry.href);
  }
};

/** What the field shows and how the keys move through it. */
const useSearch = (entries: readonly SearchEntry[]) => {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const shown = useMemo(() => matchesOf(entries, query), [entries, query]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        input.current?.focus();
        setOpen(true);
      }
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    const moves: Readonly<Record<string, () => void>> = {
      arrowDown: () => setActive((at) => Math.min(at + 1, shown.length - 1)),
      arrowUp: () => setActive((at) => Math.max(at - 1, 0)),
      enter: () => go(shown[active]),
      escape: () => {
        setOpen(false);
        input.current?.blur();
      },
    };
    // Key names start with a capital ("ArrowDown"); the table is written in camel case.
    const move = moves[event.key.charAt(0).toLowerCase() + event.key.slice(1)];

    if (move !== undefined) {
      event.preventDefault();
      move();
    }
  };

  const onChange = (value: string): void => {
    setQuery(value);
    setActive(0);
    setOpen(true);
  };

  return { input, query, open, setOpen, active, setActive, shown, onKeyDown, onChange };
};

const Results = ({
  id,
  label,
  noResults,
  shown,
  active,
  onHover,
}: {
  readonly id: string;
  readonly label: string;
  readonly noResults: string;
  readonly shown: readonly SearchEntry[];
  readonly active: number;
  readonly onHover: (index: number) => void;
}): ReactNode => (
  <ul
    id={id}
    role="listbox"
    aria-label={label}
    className="absolute inset-x-0 top-12 z-30 max-h-96 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 text-card-foreground shadow-xl"
  >
    {shown.length === 0 ? (
      <li className="px-3 py-2 text-sm text-muted-foreground">{noResults}</li>
    ) : (
      shown.map((entry, index) => (
        <li
          key={`${entry.href}-${index}`}
          id={`${id}-${index}`}
          role="option"
          aria-selected={index === active}
          className={`cursor-pointer rounded-xl px-3 py-2 text-sm ${index === active ? 'bg-muted' : ''}`}
          onMouseDown={(event) => {
            event.preventDefault();
            go(entry);
          }}
          onMouseEnter={() => onHover(index)}
        >
          <span className="block font-semibold">{entry.label}</span>
          {entry.hint === undefined ? null : (
            <span className="block text-xs text-muted-foreground">{entry.hint}</span>
          )}
        </li>
      ))
    )}
  </ul>
);

/**
 * The search field in the top bar (owner mockups, 10 Dec 2026): it finds the reader's pages,
 * the entries under them and what else the page passes in, and opens the one picked.
 * Ctrl K (Cmd K on a Mac) puts the cursor in it from anywhere on the page.
 *
 * It searches only what the page already sent the reader, so it asks the server nothing.
 */
export const SearchBox = ({
  entries,
  label,
  placeholder,
  noResults,
}: {
  readonly entries: readonly SearchEntry[];
  readonly label: string;
  readonly placeholder: string;
  readonly noResults: string;
}): ReactNode => {
  const listId = useId();
  const search = useSearch(entries);

  return (
    <div className="relative w-full max-w-md">
      <label className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 focus-within:border-primary">
        <Icon name="search" size={18} className="text-muted-foreground" />
        <span className="sr-only">{label}</span>
        <input
          ref={search.input}
          type="search"
          role="combobox"
          aria-expanded={search.open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            search.open && search.shown.length > 0 ? `${listId}-${search.active}` : undefined
          }
          autoComplete="off"
          value={search.query}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          onChange={(event) => search.onChange(event.target.value)}
          onFocus={() => search.setOpen(true)}
          onBlur={() => setTimeout(() => search.setOpen(false), 150)}
          onKeyDown={search.onKeyDown}
        />
        <kbd
          aria-hidden="true"
          className="hidden rounded-md border border-border px-1.5 text-xs text-muted-foreground sm:inline"
          dir="ltr"
        >
          Ctrl K
        </kbd>
      </label>
      {search.open ? (
        <Results
          id={listId}
          label={label}
          noResults={noResults}
          shown={search.shown}
          active={search.active}
          onHover={search.setActive}
        />
      ) : null}
    </div>
  );
};
