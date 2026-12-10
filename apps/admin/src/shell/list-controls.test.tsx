import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// The drop-down itself is a client component; this test is about the links and the range.
vi.mock('../people/filter-select', () => Object.fromEntries([['FilterSelect', (): null => null]]));

import { ListControls, apiQueryOf, listQueryOf } from './list-controls';

/** Paging for long lists (owner test 10 Dec 2026: "only 50 of 116, no next page, no 100 a page"). */

const LABELS = {
  perPage: 'a page',
  order: 'Order',
  previous: 'Previous',
  next: 'Next',
  range: '{from}–{to} of {total}',
  search: 'Search',
  empty: 'Nothing',
};

describe('a list query from the address', () => {
  it('keeps a known size, order and filter, and drops anything else', () => {
    const query = listQueryOf(
      { page: '3', size: '100', order: 'oldest', kind: 'late_arrival', other: 'x' },
      { orders: ['newest', 'oldest'], filters: ['kind'] },
    );
    expect(query).toEqual({
      page: 3,
      size: 100,
      order: 'oldest',
      filters: { kind: 'late_arrival' },
    });
    expect(apiQueryOf(query)).toBe('page=3&size=100&order=oldest&kind=late_arrival');
  });

  it('falls back to page 1 of 50 for a size or page it does not offer', () => {
    expect(
      listQueryOf({ page: '-2', size: '5000', order: "'; drop" }, { orders: ['newest'] }),
    ).toEqual({
      page: 1,
      size: 50,
      order: undefined,
      filters: {},
    });
  });
});

describe('the pager', () => {
  it('says which rows are shown and links to the next page with the same filters', () => {
    const query = listQueryOf(
      { page: '2', size: '50', kind: 'late_arrival' },
      { filters: ['kind'] },
    );
    const markup = renderToStaticMarkup(
      <ListControls
        path="/attendance"
        keep={{ view: 'exceptions', lang: 'en' }}
        query={query}
        total={116}
        labels={LABELS}
      />,
    );
    expect(markup).toContain('51–100 of 116');
    expect(markup).toContain(
      'href="/attendance?view=exceptions&amp;lang=en&amp;kind=late_arrival&amp;size=50&amp;page=3"',
    );
    expect(markup).toContain('page=1"');
  });

  it('offers no next page on the last one', () => {
    const query = listQueryOf({ page: '3', size: '50' }, {});
    const markup = renderToStaticMarkup(
      <ListControls
        path="/leave/balances"
        keep={{ lang: 'en' }}
        query={query}
        total={116}
        labels={LABELS}
      />,
    );
    expect(markup).toContain('101–116 of 116');
    expect(markup).not.toContain('rel="next"');
  });
});
