'use client';

import { useMemo, useState, type ReactNode } from 'react';

import type { DocumentRow, RowStatus } from './document-rows';

/**
 * Company › Documents, the part that changes as you click (owner, 20 Dec 2026, approved mockup):
 * the tabs All documents / Expiring soon / To check / History, the search box and the Kind,
 * Company or employee and Status filters. Everything was read once on the server; switching a tab
 * or a filter only changes what is shown, with no page reload (owner, same day: "the whole page
 * refreshed, is that practical?"). The tab is kept in the address so a link or Back opens it.
 */

export type DocumentsTab = 'all' | 'expiring' | 'check' | 'history';

const TABS: readonly DocumentsTab[] = ['all', 'expiring', 'check', 'history'];

const TONE: Readonly<Record<RowStatus, string>> = {
  check: 'bg-muted text-foreground',
  rejected: 'bg-red-100 text-red-800',
  expired: 'bg-red-100 text-red-800',
  soon: 'bg-amber-100 text-amber-900',
  valid: 'bg-emerald-100 text-emerald-800',
  none: 'bg-muted text-muted-foreground',
};

export interface TableWords {
  readonly tabs: Readonly<Record<DocumentsTab, string>>;
  readonly search: string;
  readonly kind: string;
  readonly anyKind: string;
  readonly owner: string;
  readonly anyOwner: string;
  readonly company: string;
  readonly employee: string;
  readonly status: string;
  readonly anyStatus: string;
  readonly statuses: Readonly<Record<RowStatus, string>>;
  readonly columns: readonly string[];
  readonly empty: string;
}

interface Filters {
  readonly text: string;
  readonly kind: string;
  readonly owner: string;
  readonly status: string;
}

const tabFits = (row: DocumentRow, tab: DocumentsTab): boolean => {
  if (tab === 'expiring') return row.status === 'soon' || row.status === 'expired';
  return tab !== 'check' || row.status === 'check';
};

const textFits = (row: DocumentRow, text: string): boolean => {
  const wanted = text.trim().toLowerCase();
  return (
    wanted === '' ||
    [row.title, row.otherTitle, row.belongsTo, row.kind].some((value) =>
      value.toLowerCase().includes(wanted),
    )
  );
};

const matches = (row: DocumentRow, tab: DocumentsTab, filters: Filters): boolean =>
  tabFits(row, tab) &&
  (filters.kind === '' || row.kindId === filters.kind) &&
  (filters.owner === '' || row.owner === filters.owner) &&
  (filters.status === '' || row.status === filters.status) &&
  textFits(row, filters.text);

const SELECT = 'h-11 rounded-xl border border-border bg-card px-3 text-sm';

const Picker = ({
  label,
  value,
  onChange,
  choices,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly choices: readonly { readonly value: string; readonly label: string }[];
}): ReactNode => (
  <select
    aria-label={label}
    className={SELECT}
    value={value}
    onChange={(event) => onChange(event.target.value)}
  >
    {choices.map((choice) => (
      <option key={choice.value} value={choice.value}>
        {choice.label}
      </option>
    ))}
  </select>
);

const Tabs = ({
  words,
  tab,
  onTab,
}: {
  readonly words: TableWords;
  readonly tab: DocumentsTab;
  readonly onTab: (tab: DocumentsTab) => void;
}): ReactNode => (
  <div
    role="tablist"
    className="flex w-fit flex-wrap gap-1 rounded-2xl border border-border bg-card p-1"
  >
    {TABS.map((one) => (
      <button
        key={one}
        type="button"
        role="tab"
        aria-selected={one === tab}
        className={`rounded-xl px-4 py-2 text-sm font-semibold ${
          one === tab
            ? 'bg-primary text-primary-foreground'
            : 'text-muted-foreground hover:bg-muted'
        }`}
        onClick={() => onTab(one)}
      >
        {words.tabs[one]}
      </button>
    ))}
  </div>
);

const Row = ({
  row,
  actions,
}: {
  readonly row: DocumentRow;
  readonly actions: ReactNode;
}): ReactNode => (
  <tr className="border-t border-border">
    <td className="px-3 py-3 align-top">
      <span className="block font-semibold">{row.title}</span>
      <span className="block text-xs text-muted-foreground">{row.otherTitle}</span>
    </td>
    <td className="px-3 py-3 align-top">{row.belongsTo}</td>
    <td className="px-3 py-3 align-top">{row.kind}</td>
    <td className="px-3 py-3 align-top whitespace-nowrap tabular-nums">{row.expires}</td>
    <td className="px-3 py-3 align-top">
      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[row.status]}`}>
        {row.statusText}
      </span>
    </td>
    <td className="px-3 py-3 align-top">{actions}</td>
  </tr>
);

const Table = ({
  words,
  rows,
  actions,
}: {
  readonly words: TableWords;
  readonly rows: readonly DocumentRow[];
  readonly actions: Readonly<Record<string, ReactNode>>;
}): ReactNode =>
  rows.length === 0 ? (
    <p className="text-sm text-muted-foreground">{words.empty}</p>
  ) : (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {words.columns.map((column, index) => (
              <th
                key={`${column}-${String(index)}`}
                className="px-3 py-2.5 text-start text-xs font-semibold text-muted-foreground"
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Row key={row.id} row={row} actions={actions[row.id]} />
          ))}
        </tbody>
      </table>
    </div>
  );

const useTab = (first: DocumentsTab): [DocumentsTab, (tab: DocumentsTab) => void] => {
  const [tab, setTab] = useState(first);
  const choose = (next: DocumentsTab): void => {
    setTab(next);
    const address = new URL(window.location.href);
    if (next === 'all') address.searchParams.delete('tab');
    else address.searchParams.set('tab', next);
    window.history.replaceState(null, '', address);
  };
  return [tab, choose];
};

const FilterBar = ({
  words,
  kinds,
  filters,
  set,
}: {
  readonly words: TableWords;
  readonly kinds: readonly { readonly value: string; readonly label: string }[];
  readonly filters: Filters;
  readonly set: (name: keyof Filters) => (value: string) => void;
}): ReactNode => (
  <div className="flex flex-wrap gap-2">
    <input
      type="search"
      aria-label={words.search}
      placeholder={words.search}
      className={`${SELECT} min-w-60 flex-1`}
      value={filters.text}
      onChange={(event) => set('text')(event.target.value)}
    />
    <Picker
      label={words.kind}
      value={filters.kind}
      onChange={set('kind')}
      choices={[{ value: '', label: words.anyKind }, ...kinds]}
    />
    <Picker
      label={words.owner}
      value={filters.owner}
      onChange={set('owner')}
      choices={[
        { value: '', label: words.anyOwner },
        { value: 'company', label: words.company },
        { value: 'employee', label: words.employee },
      ]}
    />
    <Picker
      label={words.status}
      value={filters.status}
      onChange={set('status')}
      choices={[
        { value: '', label: words.anyStatus },
        ...(Object.keys(words.statuses) as RowStatus[]).map((status) => ({
          value: status,
          label: words.statuses[status],
        })),
      ]}
    />
  </div>
);

export const DocumentsBrowser = ({
  words,
  rows,
  kinds,
  actions,
  history,
  first,
}: {
  readonly words: TableWords;
  readonly rows: readonly DocumentRow[];
  readonly kinds: readonly { readonly value: string; readonly label: string }[];
  /** Open, New version and Check for each row, made on the server. */
  readonly actions: Readonly<Record<string, ReactNode>>;
  /** Versions and who opened what, for the History tab. */
  readonly history: ReactNode;
  readonly first: DocumentsTab;
}): ReactNode => {
  const [tab, setTab] = useTab(first);
  const [filters, setFilters] = useState<Filters>({ text: '', kind: '', owner: '', status: '' });
  const shown = useMemo(
    () => rows.filter((row) => matches(row, tab, filters)),
    [rows, tab, filters],
  );
  const set = (name: keyof Filters) => (value: string) => setFilters({ ...filters, [name]: value });
  return (
    <div className="flex flex-col gap-4">
      <Tabs words={words} tab={tab} onTab={setTab} />
      {tab === 'history' ? (
        history
      ) : (
        <>
          <FilterBar words={words} kinds={kinds} filters={filters} set={set} />
          <Table words={words} rows={shown} actions={actions} />
        </>
      )}
    </div>
  );
};
