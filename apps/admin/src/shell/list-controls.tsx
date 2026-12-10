import type { ReactNode } from 'react';

import { FilterSelect } from '../people/filter-select';

import { UiIcon } from './ui-icons';

/**
 * Paging, page size, order and filters for a long list (owner test 10 Dec 2026: "only 50 of 116,
 * with no next page, no filter, no 100 on a page, no sort"). Everything travels in the address, so
 * a page can be bookmarked and the back button works, and the server does the paging: the list
 * shows the page it was given, and the total is the server's.
 */

export const PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 50;

type Parameters = Readonly<Record<string, string | string[] | undefined>>;

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export interface ListQuery {
  readonly page: number;
  readonly size: number;
  readonly order: string | undefined;
  readonly filters: Readonly<Record<string, string>>;
}

const pageOf = (value: string | undefined): number => {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
};

const sizeOf = (value: string | undefined): number => {
  const size = Number(value);
  return (PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_PAGE_SIZE;
};

const filtersOf = (parameters: Parameters, names: readonly string[]): Record<string, string> => {
  const chosen: Record<string, string> = {};
  for (const name of names) {
    const value = single(parameters[name])?.trim();
    if (value !== undefined && value !== '' && value.length <= 100) chosen[name] = value;
  }
  return chosen;
};

/** The list's state from the address, bounded: an unknown size, order or filter is dropped. */
export const listQueryOf = (
  parameters: Parameters,
  {
    orders = [],
    filters = [],
  }: { readonly orders?: readonly string[]; readonly filters?: readonly string[] },
): ListQuery => {
  const order = single(parameters['order']);
  return {
    page: pageOf(single(parameters['page'])),
    size: sizeOf(single(parameters['size'])),
    order: order !== undefined && orders.includes(order) ? order : undefined,
    filters: filtersOf(parameters, filters),
  };
};

/** The API's query string for one list: page, size, order and each filter. */
export const apiQueryOf = (query: ListQuery): string =>
  new URLSearchParams({
    page: String(query.page),
    size: String(query.size),
    ...(query.order === undefined ? {} : { order: query.order }),
    ...query.filters,
  }).toString();

export interface Choice {
  readonly value: string;
  readonly label: string;
}

export interface ListFilter {
  readonly name: string;
  readonly label: string;
  readonly allLabel: string;
  readonly options: readonly Choice[];
}

export interface ListLabels {
  readonly perPage: string;
  readonly order: string;
  readonly previous: string;
  readonly next: string;
  /** "{from}–{to} of {total}" */
  readonly range: string;
  readonly search: string;
  readonly empty: string;
}

/** The labels from the admin catalogue's `admin.list` keys. */
export const listLabelsOf = (list: (key: string) => string): ListLabels => ({
  perPage: list('admin.list.perPage'),
  order: list('admin.list.orderLabel'),
  previous: list('admin.list.previous'),
  next: list('admin.list.next'),
  range: list('admin.list.range'),
  search: list('admin.list.search'),
  empty: list('admin.list.empty'),
});

const hrefOf = (
  path: string,
  keep: Readonly<Record<string, string>>,
  query: ListQuery,
  page: number,
): string =>
  `${path}?${new URLSearchParams({
    ...keep,
    ...query.filters,
    ...(query.order === undefined ? {} : { order: query.order }),
    size: String(query.size),
    page: String(page),
  }).toString()}`;

const Pager = ({
  path,
  keep,
  query,
  total,
  labels,
}: {
  readonly path: string;
  readonly keep: Readonly<Record<string, string>>;
  readonly query: ListQuery;
  readonly total: number;
  readonly labels: ListLabels;
}): ReactNode => {
  const last = Math.max(1, Math.ceil(total / query.size));
  const from = total === 0 ? 0 : (query.page - 1) * query.size + 1;
  const to = Math.min(total, query.page * query.size);
  const link = 'rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted';
  const off =
    'rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground opacity-50';
  return (
    <nav className="flex flex-wrap items-center gap-3" aria-label={labels.range}>
      <span className="text-sm text-muted-foreground tabular-nums">
        {labels.range
          .replace('{from}', String(from))
          .replace('{to}', String(to))
          .replace('{total}', String(total))}
      </span>
      {query.page > 1 ? (
        <a className={link} href={hrefOf(path, keep, query, query.page - 1)} rel="prev">
          {labels.previous}
        </a>
      ) : (
        <span className={off}>{labels.previous}</span>
      )}
      {query.page < last ? (
        <a className={link} href={hrefOf(path, keep, query, query.page + 1)} rel="next">
          {labels.next}
        </a>
      ) : (
        <span className={off}>{labels.next}</span>
      )}
    </nav>
  );
};

const OrderAndSize = ({
  query,
  orders,
  labels,
}: {
  readonly query: ListQuery;
  readonly orders: readonly Choice[];
  readonly labels: ListLabels;
}): ReactNode => (
  <>
    {orders.length === 0 ? null : (
      <FilterSelect
        name="order"
        label={labels.order}
        allLabel={orders[0]?.label ?? labels.order}
        value={query.order === orders[0]?.value ? undefined : query.order}
        options={orders.slice(1)}
        icon={<UiIcon name="chevronDown" />}
        searchLabel={labels.search}
        emptyLabel={labels.empty}
      />
    )}
    <FilterSelect
      name="size"
      label={labels.perPage}
      allLabel={`${String(DEFAULT_PAGE_SIZE)} ${labels.perPage}`}
      value={query.size === DEFAULT_PAGE_SIZE ? undefined : String(query.size)}
      options={PAGE_SIZES.filter((size) => size !== DEFAULT_PAGE_SIZE).map((size) => ({
        value: String(size),
        label: `${String(size)} ${labels.perPage}`,
      }))}
      icon={<UiIcon name="listChecks" />}
      searchLabel={labels.search}
      emptyLabel={labels.empty}
    />
  </>
);

export const ListControls = ({
  path,
  keep,
  query,
  total,
  orders = [],
  filters = [],
  labels,
}: {
  readonly path: string;
  /** Parameters the page itself needs (the view, the language), kept on every link. */
  readonly keep: Readonly<Record<string, string>>;
  readonly query: ListQuery;
  readonly total: number;
  readonly orders?: readonly Choice[];
  readonly filters?: readonly ListFilter[];
  readonly labels: ListLabels;
}): ReactNode => (
  <div className="flex flex-col gap-3">
    <form method="get" action={path} className="flex flex-wrap items-center gap-3">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {filters.map((filter) => (
        <FilterSelect
          key={filter.name}
          name={filter.name}
          label={filter.label}
          allLabel={filter.allLabel}
          value={query.filters[filter.name]}
          options={filter.options}
          icon={<UiIcon name="layers" />}
          searchLabel={labels.search}
          emptyLabel={labels.empty}
        />
      ))}
      <OrderAndSize query={query} orders={orders} labels={labels} />
      <button type="submit" className="sr-only">
        {labels.search}
      </button>
    </form>
    <Pager path={path} keep={keep} query={query} total={total} labels={labels} />
  </div>
);
