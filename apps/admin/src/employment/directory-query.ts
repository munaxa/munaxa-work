import type { DirectoryRow } from './directory-data';

/**
 * The search, Status and Type filters, order and pages of the Employment list (owner mockup,
 * 10 Dec 2026). They work on the rows the list already read, so they add no request, and they live
 * in the address so a reader can share or reload exactly what they see. The mockup's Start date
 * filter is left out at the owner's word.
 */

export const SORTS = ['name-asc', 'name-desc', 'number-asc', 'number-desc'] as const;
export type Sort = (typeof SORTS)[number];

export const PAGE_SIZE = 10;

export interface DirectoryQuery {
  readonly q: string | undefined;
  readonly status: string | undefined;
  readonly type: string | undefined;
  readonly sort: Sort;
  readonly page: number;
}

const filled = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
};

const isSort = (value: string | undefined): value is Sort =>
  (SORTS as readonly (string | undefined)[]).includes(value);

export const queryOf = (parameter: (name: string) => string | undefined): DirectoryQuery => {
  const sort = parameter('sort');
  const page = Number.parseInt(parameter('page') ?? '1', 10);
  return {
    q: filled(parameter('q')),
    status: filled(parameter('status')),
    type: filled(parameter('type')),
    sort: isSort(sort) ? sort : 'name-asc',
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
};

/** The order statuses are offered in. */
const STATUS_ORDER = ['active', 'pending_approval', 'draft', 'suspended', 'ended'];

export interface DirectoryChoices {
  readonly statuses: readonly string[];
  readonly types: readonly string[];
}

/** The statuses and job types the list holds: a filter never offers a choice that shows nothing. */
export const choicesOf = (rows: readonly DirectoryRow[]): DirectoryChoices => {
  const statuses = new Set(rows.map((row) => row.status));
  return {
    statuses: [
      ...STATUS_ORDER.filter((status) => statuses.has(status)),
      ...[...statuses].filter((status) => !STATUS_ORDER.includes(status)),
    ],
    types: [...new Set(rows.map((row) => row.typeCode))].sort(),
  };
};

/** Search reads the name, the employee number and the employment number. */
const found = (row: DirectoryRow, q: string | undefined): boolean => {
  if (q === undefined) return true;
  const term = q.toLocaleLowerCase();
  return [row.name, row.employeeNumber, row.employmentNumber].some(
    (text) => text?.toLocaleLowerCase().includes(term) === true,
  );
};

const passes = (row: DirectoryRow, query: DirectoryQuery): boolean =>
  found(row, query.q) &&
  (query.status === undefined || row.status === query.status) &&
  (query.type === undefined || row.typeCode === query.type);

const comparer =
  (sort: Sort, locale: string) =>
  (left: DirectoryRow, right: DirectoryRow): number => {
    const byName = (left.name ?? '').localeCompare(right.name ?? '', locale);
    const byNumber = left.employmentNumber.localeCompare(right.employmentNumber, 'en', {
      numeric: true,
    });
    const order = sort.startsWith('name') ? byName || byNumber : byNumber;
    return sort.endsWith('desc') ? -order : order;
  };

export interface DirectoryPage {
  readonly rows: readonly DirectoryRow[];
  /** How many rows pass the search and filters, across every page. */
  readonly matching: number;
  readonly page: number;
  readonly pages: number;
  /** The first row shown, counted from 1; 0 when none. */
  readonly from: number;
  readonly to: number;
}

export const pageOf = (
  rows: readonly DirectoryRow[],
  query: DirectoryQuery,
  locale: string,
): DirectoryPage => {
  const kept = rows.filter((row) => passes(row, query)).sort(comparer(query.sort, locale));
  const pages = Math.max(1, Math.ceil(kept.length / PAGE_SIZE));
  const page = Math.min(query.page, pages);
  const start = (page - 1) * PAGE_SIZE;
  const shown = kept.slice(start, start + PAGE_SIZE);
  return {
    rows: shown,
    matching: kept.length,
    page,
    pages,
    from: shown.length === 0 ? 0 : start + 1,
    to: start + shown.length,
  };
};

/** The list's address with one page chosen, keeping the reader's search, filters and order. */
export const pageHref = (
  language: string,
  query: DirectoryQuery,
  asOf: string | undefined,
  page: number,
): string => {
  const parameters = new URLSearchParams({ lang: language });
  if (query.q !== undefined) parameters.set('q', query.q);
  if (query.status !== undefined) parameters.set('status', query.status);
  if (query.type !== undefined) parameters.set('type', query.type);
  if (query.sort !== 'name-asc') parameters.set('sort', query.sort);
  if (asOf !== undefined) parameters.set('asOf', asOf);
  if (page > 1) parameters.set('page', String(page));
  return `/employment?${parameters.toString()}`;
};
