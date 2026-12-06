'use client';

import { useMemo, useState, type ReactNode } from 'react';

/**
 * Choosing the people a clock-in rule applies to (owner ask 6 Dec 2026: "make adding people to a
 * rule easier, multi select, search, sort by number or alphabet").
 *
 * A search box filters by name and employee number, a sort switches between employee number and
 * name, and each person has a tick box; "Select all shown" ticks everyone the search left. The ticked
 * people travel with the form as one hidden `employmentId` field each, so somebody ticked and then
 * hidden by a later search is still sent.
 */

export interface PickablePerson {
  readonly employmentId: string;
  readonly name?: string | undefined;
  readonly number: string;
}

export interface PeoplePickerLabels {
  readonly search: string;
  readonly sortBy: string;
  readonly byNumber: string;
  readonly byName: string;
  readonly selectShown: string;
  readonly clear: string;
  readonly chosen: string;
  readonly nobody: string;
  readonly noName: string;
}

type Sort = 'number' | 'name';

const FIELD = 'h-10 rounded-md border border-input bg-background px-3 text-sm';

const compare = (sort: Sort, language: string) => {
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
  return (a: PickablePerson, b: PickablePerson): number =>
    sort === 'number'
      ? collator.compare(a.number, b.number)
      : collator.compare(a.name ?? '￿', b.name ?? '￿') || collator.compare(a.number, b.number);
};

const matches = (person: PickablePerson, term: string): boolean => {
  if (term === '') return true;
  const needle = term.toLocaleLowerCase();
  return (
    person.number.toLocaleLowerCase().includes(needle) ||
    (person.name?.toLocaleLowerCase().includes(needle) ?? false)
  );
};

const Controls = ({
  labels,
  term,
  sort,
  onTerm,
  onSort,
}: {
  readonly labels: PeoplePickerLabels;
  readonly term: string;
  readonly sort: Sort;
  readonly onTerm: (value: string) => void;
  readonly onSort: (value: Sort) => void;
}): ReactNode => (
  <div className="flex flex-wrap items-end gap-3">
    <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-sm font-medium">
      {labels.search}
      <input
        type="search"
        className={FIELD}
        value={term}
        onChange={(event) => {
          onTerm(event.target.value);
        }}
      />
    </label>
    <label className="flex flex-col gap-1 text-sm font-medium">
      {labels.sortBy}
      <select
        className={FIELD}
        value={sort}
        onChange={(event) => {
          onSort(event.target.value === 'name' ? 'name' : 'number');
        }}
      >
        <option value="number">{labels.byNumber}</option>
        <option value="name">{labels.byName}</option>
      </select>
    </label>
  </div>
);

const Choices = ({
  labels,
  shown,
  chosen,
  onToggle,
}: {
  readonly labels: PeoplePickerLabels;
  readonly shown: readonly PickablePerson[];
  readonly chosen: ReadonlySet<string>;
  readonly onToggle: (id: string) => void;
}): ReactNode => (
  <ul className="max-h-72 overflow-y-auto rounded-xl border border-border bg-background">
    {shown.length === 0 ? (
      <li className="px-3 py-3 text-sm text-muted-foreground">{labels.nobody}</li>
    ) : (
      shown.map((person) => (
        <li key={person.employmentId} className="border-t border-border first:border-t-0">
          <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={chosen.has(person.employmentId)}
              onChange={() => {
                onToggle(person.employmentId);
              }}
            />
            <span className="flex-1">{person.name ?? labels.noName}</span>
            <bdi className="text-xs text-muted-foreground">{person.number}</bdi>
          </label>
        </li>
      ))
    )}
  </ul>
);

export const PeoplePicker = ({
  people,
  labels,
  language,
}: {
  readonly people: readonly PickablePerson[];
  readonly labels: PeoplePickerLabels;
  readonly language: string;
}): ReactNode => {
  const [term, setTerm] = useState('');
  const [sort, setSort] = useState<Sort>('number');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());

  const shown = useMemo(
    () => people.filter((person) => matches(person, term.trim())).sort(compare(sort, language)),
    [people, term, sort, language],
  );

  const toggle = (id: string): void => {
    setChosen((before) => {
      const next = new Set(before);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <Controls labels={labels} term={term} sort={sort} onTerm={setTerm} onSort={setSort} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button
          type="button"
          className="rounded-md border border-primary/40 px-3 py-1.5 font-medium text-primary hover:bg-primary/5"
          onClick={() => {
            setChosen((before) => new Set([...before, ...shown.map((p) => p.employmentId)]));
          }}
        >
          {labels.selectShown}
        </button>
        <button
          type="button"
          className="rounded-md px-3 py-1.5 font-medium text-muted-foreground hover:bg-muted"
          onClick={() => {
            setChosen(new Set());
          }}
        >
          {labels.clear}
        </button>
        <span className="text-muted-foreground" aria-live="polite">
          {labels.chosen.replace('{count}', String(chosen.size))}
        </span>
      </div>
      <Choices labels={labels} shown={shown} chosen={chosen} onToggle={toggle} />
      {[...chosen].map((id) => (
        <input key={id} type="hidden" name="employmentId" value={id} />
      ))}
    </div>
  );
};
