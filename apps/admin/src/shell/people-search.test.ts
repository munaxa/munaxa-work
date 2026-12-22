import { afterEach, describe, expect, it, vi } from 'vitest';

import { searchPeople } from './people-search';

/**
 * The top bar's people search (3 Dec 2026): what it asks the API, and what it offers back.
 */

const BASE = 'http://127.0.0.1:3000/api/v1';
const PERSON = '01900000-0000-7000-8000-00000000p001';
const JOB = '01900000-0000-7000-8000-00000000e001';

const json = (body: unknown): Promise<Response> =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );

const person = {
  personId: PERSON,
  personNumber: 'P-000123',
  legalName: { en: 'Yousef Haddad', ar: 'يوسف حداد' },
  status: 'active',
};

const job = {
  employmentId: JOB,
  employmentNumber: 'EMP-2026-000007',
  personId: PERSON,
  personName: { en: 'Yousef Haddad', ar: 'يوسف حداد' },
  status: 'active',
  startDate: '2026-01-01',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('searching people from the top bar', () => {
  it('asks nothing for fewer than two letters, or for something that is not text', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (input: string) => {
      asked.push(input);
      return json({ items: [] });
    });

    expect(await searchPeople('y', 'en')).toEqual([]);
    expect(await searchPeople({ term: 'yousef' }, 'en')).toEqual([]);
    expect(asked).toHaveLength(0);
  });

  it('finds a person by name and opens their page, showing "name" and the employee number', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (input: string) => {
      asked.push(input);
      if (input.startsWith(`${BASE}/people?term=yousef`)) return json({ items: [person] });
      if (input.startsWith(`${BASE}/employments?personId=`)) return json({ items: [job] });
      return json({ items: [] });
    });

    const hits = await searchPeople(' yousef ', 'en');

    expect(hits).toEqual([
      {
        key: `job:${JOB}`,
        name: 'Yousef Haddad',
        // The employee number only, and the person's one page (owner 22 Dec 2026).
        detail: 'EMP-2026-000007',
        ended: false,
        href: `/people/${PERSON}?lang=en`,
      },
    ]);
    expect(asked.some((url) => url.startsWith(`${BASE}/employments?term=yousef`))).toBe(true);
  });

  it('finds a job by employee number, in Arabic for an Arabic reader', async () => {
    vi.stubGlobal('fetch', (input: string) =>
      input.startsWith(`${BASE}/employments?term=`) ? json({ items: [job] }) : json({ items: [] }),
    );

    const [hit] = await searchPeople('000007', 'ar');

    expect(hit?.name).toBe('يوسف حداد');
    expect(hit?.href).toBe(`/people/${PERSON}?lang=ar`);
  });

  it('searches an email address as an exact contact, not as a name', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (input: string) => {
      asked.push(input);
      return json({ items: [] });
    });

    await searchPeople('yousef@example.com', 'en');

    expect(asked).toEqual([`${BASE}/people?contactValue=yousef%40example.com&page=1&size=8`]);
  });

  it('offers the person page for somebody with no job yet', async () => {
    vi.stubGlobal('fetch', (input: string) =>
      input.startsWith(`${BASE}/people?`) ? json({ items: [person] }) : json({ items: [] }),
    );

    const [hit] = await searchPeople('haddad', 'en');

    expect(hit?.href).toBe(`/people/${PERSON}?lang=en`);
  });

  it('finds nothing, rather than failing, when the API refuses', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 403 })));

    expect(await searchPeople('yousef', 'en')).toEqual([]);
  });
});
