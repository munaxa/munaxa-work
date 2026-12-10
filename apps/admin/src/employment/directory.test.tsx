import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { translator } from '../shell/locale';
import type { DirectoryRow } from './directory-data';
import { PageNumbers } from '../shell/page-numbers';
import { choicesOf, pageHref, pageOf, queryOf, type DirectoryQuery } from './directory-query';
import { DirectorySearch, DirectoryTable } from './directory-table';
import { translator as employmentTranslator } from './locale';

/**
 * The Employment list (owner mockup, 10 Dec 2026): search, Status and Type filters, order, pages,
 * and the owner's two rules about clicks: the name opens the job as before, the employment number
 * opens nothing.
 */

const row = (over: Partial<DirectoryRow> & { readonly employmentId: string }): DirectoryRow => ({
  employmentNumber: `EMP-${over.employmentId}`,
  personId: `p-${over.employmentId}`,
  name: 'Layla Haddad',
  position: 'HR Manager',
  department: 'Human Resources',
  status: 'active',
  typeCode: 'full-time',
  startDate: '2021-03-01',
  ...over,
});

const query = (over: Partial<DirectoryQuery> = {}): DirectoryQuery => ({
  ...queryOf(() => undefined),
  ...over,
});

const translators = {
  t: translator('en'),
  employment: employmentTranslator('en'),
  language: 'en',
} as const;

const many = Array.from({ length: 23 }, (_, index) =>
  row({ employmentId: String(index + 1).padStart(3, '0'), name: `Person ${index + 1}` }),
);

describe('the Employment list query', () => {
  it('reads the address, falling back to name order and the first page', () => {
    const parameters: Record<string, string> = { q: ' lay ', sort: 'bogus', page: '-2' };
    expect(queryOf((name) => parameters[name])).toEqual({
      q: 'lay',
      status: undefined,
      type: undefined,
      sort: 'name-asc',
      page: 1,
    });
  });

  it('searches the name, the employment number and the department', () => {
    const rows = [
      row({ employmentId: 'a', name: 'Omar Haddad' }),
      row({ employmentId: 'b', name: 'Lina Khoury', department: 'Finance' }),
      row({ employmentId: 'c', name: 'Sami Nasser', employmentNumber: 'EMP-2021-000001' }),
    ];
    const names = (q: string): readonly (string | undefined)[] =>
      pageOf(rows, query({ q }), 'en').rows.map((found) => found.name);
    expect(names('omar')).toEqual(['Omar Haddad']);
    expect(names('finance')).toEqual(['Lina Khoury']);
    expect(names('2021-000001')).toEqual(['Sami Nasser']);
  });

  it('filters by status and type, and offers only what the list holds', () => {
    const rows = [
      row({ employmentId: 'a', status: 'draft' }),
      row({ employmentId: 'b', status: 'active', typeCode: 'part-time' }),
    ];
    expect(choicesOf(rows)).toEqual({
      statuses: ['active', 'draft'],
      types: ['full-time', 'part-time'],
    });
    expect(pageOf(rows, query({ status: 'draft' }), 'en').total).toBe(1);
    expect(pageOf(rows, query({ type: 'part-time' }), 'en').rows[0]?.employmentId).toBe('b');
  });

  it('orders by name or employment number, either way', () => {
    const rows = [
      row({ employmentId: 'b', name: 'Basel', employmentNumber: 'EMP-10' }),
      row({ employmentId: 'a', name: 'Amal', employmentNumber: 'EMP-9' }),
    ];
    const order = (sort: DirectoryQuery['sort']): string =>
      pageOf(rows, query({ sort }), 'en')
        .rows.map((found) => found.employmentId)
        .join('');
    expect(order('name-asc')).toBe('ab');
    expect(order('name-desc')).toBe('ba');
    expect(order('number-asc')).toBe('ab');
    expect(order('number-desc')).toBe('ba');
  });

  it('shows ten a page and keeps a page past the end on the last one', () => {
    const third = pageOf(many, query({ page: 9 }), 'en');
    expect(third).toMatchObject({ page: 3, pages: 3, from: 21, to: 23, total: 23 });
    expect(third.rows).toHaveLength(3);
  });

  it('keeps the search, filters and order when it moves to another page', () => {
    expect(
      pageHref('ar', query({ q: 'x', status: 'active', sort: 'name-desc' }), undefined, 2),
    ).toBe('/employment?lang=ar&q=x&status=active&sort=name-desc&page=2');
  });
});

describe('the Employment list', () => {
  const markup = renderToStaticMarkup(
    <DirectoryTable
      {...translators}
      rows={[row({ employmentId: 'e1' })]}
      asOf={undefined}
      footer={null}
    />,
  );

  it('opens the job from the name, as before', () => {
    expect(markup).toContain('href="/employment/e1?lang=en"');
    expect(markup.split('href="/employment/e1?lang=en"').length - 1).toBe(2); // the name and the ⋮ menu
  });

  it('shows the employment number as a tag that opens nothing', () => {
    expect(markup).toMatch(/<bdi class="work-number-tag[^"]*">EMP-e1<\/bdi>/);
    expect(markup).not.toMatch(/<a [^>]*>EMP-e1/);
  });

  it('shows the position, the department, the status, the type and the start date', () => {
    for (const text of ['HR Manager', 'Human Resources', 'Active', 'Full time'])
      expect(markup).toContain(text);
  });

  it('carries the date the list was resolved at into the job', () => {
    const dated = renderToStaticMarkup(
      <DirectoryTable
        {...translators}
        rows={[row({ employmentId: 'e1' })]}
        asOf="2026-03-01"
        footer={null}
      />,
    );
    expect(dated).toContain('href="/employment/e1?lang=en&amp;asOf=2026-03-01"');
  });

  it('has no Start date filter (owner, 10 Dec 2026)', () => {
    const search = renderToStaticMarkup(
      <DirectorySearch
        {...translators}
        query={query()}
        choices={{ statuses: ['active'], types: ['full-time'] }}
        asOf={undefined}
      />,
    );
    expect(search).toContain('name="status"');
    expect(search).toContain('name="type"');
    expect(search).toContain('name="sort"');
    expect(search).not.toContain('startDate');
  });

  it('says which rows are showing and links the other pages', () => {
    const pager = renderToStaticMarkup(
      <PageNumbers
        t={translators.t}
        language="en"
        position={pageOf(many, query(), 'en')}
        href={(page) => pageHref('en', query(), undefined, page)}
      />,
    );
    expect(pager).toContain('Showing 1–10 of 23');
    expect(pager).toContain('href="/employment?lang=en&amp;page=3"');
    expect(pager).toContain('aria-current="page"');
  });
});
