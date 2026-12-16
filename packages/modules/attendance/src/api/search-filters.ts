import { CIVIL_DATE_PATTERN } from './attendance.dto.js';

/**
 * The search filters that arrive as plain strings, listed once per search.
 *
 * Apart from the controllers because a controller's budget is 150 lines and this is a list rather
 * than transport logic — and because listing them in one place is what stops a filter existing in
 * the query handler and being silently unreachable from the API.
 */

const filtersOf = (
  query: Record<string, string>,
  keys: readonly string[],
): Record<string, string> =>
  Object.fromEntries(
    keys.filter((key) => query[key] !== undefined).map((key) => [key, query[key] as string]),
  );

export const dayFilters = (query: Record<string, string>): Record<string, string> =>
  filtersOf(query, ['employmentId', 'state', 'dayKind', 'fromDate', 'toDate']);

export const eventFilters = (query: Record<string, string>): Record<string, string> =>
  filtersOf(query, ['employmentId', 'source', 'kind', 'fromDate', 'toDate']);

export const exceptionFilters = (query: Record<string, string>): Record<string, string> =>
  filtersOf(query, ['employmentId', 'kind', 'severity', 'state', 'fromDate', 'toDate', 'order']);

const isCalendarDate = (value: string): boolean => {
  if (!CIVIL_DATE_PATTERN.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
};

/**
 * The correction queue's filters. A date that is not a calendar date is dropped rather than passed
 * on, so a hand-edited address lists everything instead of failing the page.
 */
export const correctionFilters = (query: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(
      filtersOf(query, ['employmentId', 'state', 'kind', 'fromDate', 'toDate']),
    ).filter(([key, value]) => !key.endsWith('Date') || isCalendarDate(value)),
  );

/** A paging parameter from the query string, bounded rather than trusted. */
export const paging = (query: Record<string, string>): { page: number; size: number } => ({
  page: positiveInteger(query['page'], 1),
  size: positiveInteger(query['size'], DEFAULT_PAGE_SIZE),
});

const DEFAULT_PAGE_SIZE = 25;

const positiveInteger = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};
