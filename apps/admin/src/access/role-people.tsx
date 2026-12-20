'use client';

import { useMemo, useState, type ReactNode } from 'react';

/**
 * Who holds a role, and giving it, in the Roles side panel (owner, 20 Dec 2026: "if I have 200
 * employees the list will be long"). The count, a search box, ten at a time with page numbers,
 * and a searchable picker that gives the role to several people at once. Everything was read on
 * the server; searching and paging only change what is shown.
 */

const PER_PAGE = 10;

export interface Holder {
  readonly id: string;
  readonly name: string;
  /** "Take away", made on the server. */
  readonly action: ReactNode;
}

const INPUT = 'h-10 w-full rounded-xl border border-border bg-card px-3 text-sm';

const found = <T extends { readonly name: string }>(
  items: readonly T[],
  text: string,
): readonly T[] => {
  const wanted = text.trim().toLowerCase();
  return wanted === '' ? items : items.filter((item) => item.name.toLowerCase().includes(wanted));
};

const Pages = ({
  count,
  page,
  onPage,
  label,
}: {
  readonly count: number;
  readonly page: number;
  readonly onPage: (page: number) => void;
  readonly label: string;
}): ReactNode => {
  const last = Math.ceil(count / PER_PAGE);
  if (last <= 1) return null;
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1">
      {Array.from({ length: last }, (_, index) => index + 1).map((number) => (
        <button
          key={number}
          type="button"
          aria-current={number === page ? 'page' : undefined}
          className={`size-8 rounded-lg text-sm ${
            number === page ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
          }`}
          onClick={() => onPage(number)}
        >
          {number}
        </button>
      ))}
    </nav>
  );
};

export const HolderList = ({
  holders,
  search,
  pagesLabel,
  none,
}: {
  readonly holders: readonly Holder[];
  readonly search: string;
  readonly pagesLabel: string;
  readonly none: string;
}): ReactNode => {
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const shown = useMemo(() => found(holders, text), [holders, text]);
  const start = (page - 1) * PER_PAGE;
  return (
    <div className="flex flex-col gap-2">
      {holders.length > PER_PAGE ? (
        <input
          type="search"
          aria-label={search}
          placeholder={search}
          className={INPUT}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setPage(1);
          }}
        />
      ) : null}
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">{none}</p> : null}
      <ul className="flex flex-col">
        {shown.slice(start, start + PER_PAGE).map((holder) => (
          <li
            key={holder.id}
            className="flex items-center justify-between gap-2 border-b border-border py-2 text-sm"
          >
            <span>{holder.name}</span>
            {holder.action}
          </li>
        ))}
      </ul>
      <Pages count={shown.length} page={page} onPage={setPage} label={pagesLabel} />
    </div>
  );
};

/** Ticks for the people found; the form around it sends every ticked `membershipId`. */
export const PeoplePicker = ({
  people,
  search,
  picked,
}: {
  readonly people: readonly { readonly id: string; readonly name: string }[];
  readonly search: string;
  /** "{count} chosen". */
  readonly picked: string;
}): ReactNode => {
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const shown = useMemo(() => found(people, text).slice(0, 50), [people, text]);
  const flip = (id: string): void => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setChosen(next);
  };
  return (
    <div className="flex flex-col gap-2">
      <input
        type="search"
        aria-label={search}
        placeholder={search}
        className={INPUT}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {[...chosen].map((id) => (
        <input key={id} type="hidden" name="membershipId" value={id} />
      ))}
      <ul className="flex max-h-64 flex-col overflow-y-auto rounded-xl border border-border">
        {shown.map((person) => (
          <li key={person.id}>
            <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-muted">
              <input
                type="checkbox"
                checked={chosen.has(person.id)}
                onChange={() => flip(person.id)}
              />
              {person.name}
            </label>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {picked.replace('{count}', String(chosen.size))}
      </p>
    </div>
  );
};
