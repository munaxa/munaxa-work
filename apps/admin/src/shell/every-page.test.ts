import { afterEach, describe, expect, it, vi } from 'vitest';

import { everyPage, everyPageOutcome } from './every-page';

/**
 * Reading every page of a list (owner test 29 Dec 2026: the Employees list stopped at 100 people,
 * so Yazan, the 101st, was missing from it and from its search).
 */

const rows = (from: number, count: number): readonly { readonly n: number }[] =>
  Array.from({ length: count }, (_, index) => ({ n: from + index }));

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A list of `size` rows the fake API answers 100 a page, with what each request asked. */
const serve = (size: number, failPage?: number): string[] => {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL) => {
      const url = new URL(String(input));
      asked.push(`${url.pathname}${url.search}`);
      const page = Number(url.searchParams.get('page'));
      if (page === failPage) return Promise.resolve(json({ code: 'work.fault' }, 500));
      const start = (page - 1) * 100;
      return Promise.resolve(
        json({ items: rows(start, Math.max(0, Math.min(100, size - start))), total: size }),
      );
    }),
  );
  return asked;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('everyPage', () => {
  it('reads past the first 100 rows', async () => {
    const asked = serve(205);
    const found = await everyPage<{ readonly n: number }>('/people');
    expect(found?.items).toHaveLength(205);
    expect(found?.items.at(-1)).toEqual({ n: 204 });
    expect([...asked].sort()).toEqual([
      '/api/v1/people?page=1&size=100',
      '/api/v1/people?page=2&size=100',
      '/api/v1/people?page=3&size=100',
    ]);
  });

  it('stops after one page when the list fits on it', async () => {
    const asked = serve(40);
    expect((await everyPage('/employments'))?.items).toHaveLength(40);
    expect(asked).toHaveLength(1);
  });

  it('keeps a query the path already carries', async () => {
    const asked = serve(3);
    await everyPage('/people?asOf=2026-12-01');
    expect(asked).toEqual(['/api/v1/people?asOf=2026-12-01&page=1&size=100']);
  });

  it('answers the first page refusal', async () => {
    serve(205, 1);
    expect((await everyPageOutcome('/people')).kind).toBe('unavailable');
    expect(await everyPage('/people')).toBeUndefined();
  });

  it('keeps what it read when a later page fails, and nothing after the gap', async () => {
    serve(305, 3);
    const found = await everyPageOutcome('/people');
    expect(found.kind === 'ok' ? found.value : []).toHaveLength(200);
  });
});
