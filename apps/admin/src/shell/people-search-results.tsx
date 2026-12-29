'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CommandGroup, CommandItem } from '@munaxa/ui';

import { navIcon } from './nav-icons';
import { searchPeople, type PeopleHit } from './people-search';
import { PickedHint, RowMark, SEARCH_GROUP, SEARCH_ROW } from './search-window';

/**
 * The people half of the top bar's search (owner request 3 Dec 2026): the hook that asks the API
 * once typing pauses, and the group of people it found. The screens half stays in `top-bar-tools`.
 */

/** What the people half of the search says, in the reader's language. */
export interface PeopleLabels {
  readonly heading: string;
  readonly searching: string;
  readonly ended: string;
}

/** How long typing must pause before the people search asks the API, so a name is one request. */
const PAUSE_MS = 250;

/**
 * People matching what was typed, asked of the API once typing pauses (owner request 3 Dec 2026).
 *
 * The answer that arrives is kept only if it is the answer to what the field says now: a slow reply
 * to "yo" must not replace the reply to "yousef".
 */
export const usePeopleSearch = (
  query: string,
  language: string,
): { readonly hits: readonly PeopleHit[]; readonly busy: boolean } => {
  const [hits, setHits] = useState<readonly PeopleHit[]>([]);
  const [busy, setBusy] = useState(false);
  const latest = useRef(query);
  latest.current = query;

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setHits([]);
      setBusy(false);
      return undefined;
    }
    setBusy(true);
    const timer = window.setTimeout(() => {
      const current = (): boolean => latest.current.trim() === term;
      searchPeople(term, language)
        .then((answer) => {
          if (current()) setHits(answer);
        })
        .catch(() => {
          if (current()) setHits([]);
        })
        .finally(() => {
          if (current()) setBusy(false);
        });
    }, PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [query, language]);

  return { hits, busy };
};

/**
 * The people found, above the screens. `forceMount` because the API already matched them: the
 * palette's own filter scores the typed text against the visible label and would hide a person
 * found by employee number or email.
 */
export const PeopleGroup = ({
  hits,
  labels,
  onPick,
}: {
  readonly hits: readonly PeopleHit[];
  readonly labels: PeopleLabels;
  readonly onPick: () => void;
}): ReactNode =>
  hits.length === 0 ? null : (
    <CommandGroup heading={labels.heading} className={SEARCH_GROUP} forceMount>
      {hits.map((hit) => (
        <CommandItem
          key={hit.key}
          value={`person ${hit.key}`}
          forceMount
          className={SEARCH_ROW}
          onSelect={() => {
            onPick();
            window.location.assign(hit.href);
          }}
        >
          {hit.photo === undefined ? (
            <RowMark>{navIcon('people')}</RowMark>
          ) : (
            // The person's own picture (owner test 16 Dec 2026), from this portal's no-store route.
            <img
              src={hit.photo}
              alt=""
              aria-hidden="true"
              className="size-9 shrink-0 rounded-full object-cover"
            />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{hit.name}</span>
            {/* Numbers read left to right, but the line sits on the reading side of the row. */}
            <span className="block truncate text-xs text-muted-foreground">
              <bdi dir="ltr">{hit.detail}</bdi>
            </span>
          </span>
          {hit.ended ? (
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {labels.ended}
            </span>
          ) : null}
          <PickedHint />
        </CommandItem>
      ))}
    </CommandGroup>
  );
