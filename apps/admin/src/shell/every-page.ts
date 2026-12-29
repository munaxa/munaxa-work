import { apiOutcome, type ApiOutcome } from './api-request';

/**
 * Every page of one list the API pages, read as the signed-in person.
 *
 * The API answers at most 100 rows a page. A screen that read only the first page lost everyone
 * after the 100th (owner test 29 Dec 2026: Yazan was missing from the Employees list and its
 * search, yet the top bar's search found him), because a company with the demo staff and the
 * fingerprint test staff holds more than 200 people.
 *
 * The first page decides the outcome: a refusal there is the screen's refusal. A later page that
 * fails ends the reading with what was read so far, rather than throwing the whole list away.
 */

/** The largest page the API serves. */
export const PAGE_SIZE = 100;

/** At most this many pages (10,000 rows), so a fault can never loop for ever. */
const MAX_PAGES = 100;

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total?: number;
}

const itemsOf = <TItem>(answer: Paged<TItem> | readonly TItem[]): readonly TItem[] =>
  Array.isArray(answer) ? answer : (answer as Paged<TItem>).items;

const totalOf = <TItem>(answer: Paged<TItem> | readonly TItem[]): number | undefined =>
  Array.isArray(answer) ? undefined : (answer as Paged<TItem>).total;

const pagePath = (path: string, page: number): string =>
  `${path}${path.includes('?') ? '&' : '?'}page=${String(page)}&size=${String(PAGE_SIZE)}`;

/** One later page's rows, or nothing when it could not be read. */
const laterPage = async <TItem>(
  path: string,
  page: number,
): Promise<readonly TItem[] | undefined> => {
  const answer = await apiOutcome<Paged<TItem> | readonly TItem[]>(pagePath(path, page));
  return answer.kind === 'ok' ? itemsOf(answer.value) : undefined;
};

/**
 * Every row of `path` (which carries no page or size of its own), or the first page's refusal.
 *
 * When the first page says how many rows there are, the other pages are asked for together, so a
 * list of 300 costs about one page's wait rather than three. Without a total they are read one
 * after another until a short page.
 */
export const everyPageOutcome = async <TItem>(
  path: string,
): Promise<ApiOutcome<readonly TItem[]>> => {
  const first = await apiOutcome<Paged<TItem> | readonly TItem[]>(pagePath(path, 1));
  if (first.kind !== 'ok') return first;
  const items: TItem[] = [...itemsOf(first.value)];
  if (items.length < PAGE_SIZE) return { kind: 'ok', value: items };
  const total = totalOf(first.value);

  if (total !== undefined) {
    const pages = Math.min(MAX_PAGES, Math.ceil(total / PAGE_SIZE));
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
        laterPage<TItem>(path, index + 2),
      ),
    );
    // A page that failed ends the list there, so no row after a gap is shown as if none were missing.
    for (const rows of rest) {
      if (rows === undefined) break;
      items.push(...rows);
    }
    return { kind: 'ok', value: items };
  }

  for (let page = 2; page <= MAX_PAGES; page += 1) {
    const rows = await laterPage<TItem>(path, page);
    if (rows === undefined) break;
    items.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return { kind: 'ok', value: items };
};

/** Every row of `path` in the API's `{ items }` shape, or nothing when the first page is refused. */
export const everyPage = async <TItem>(
  path: string,
): Promise<{ readonly items: readonly TItem[] } | undefined> => {
  const answer = await everyPageOutcome<TItem>(path);
  return answer.kind === 'ok' ? { items: answer.value } : undefined;
};
