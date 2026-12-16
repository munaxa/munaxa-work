import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jobPeople } from './choices';
import { JobName, PersonName } from './job-name';
import { initialsOf, photoAddress } from './person-avatar';

/**
 * Employee pictures on every screen (owner test, 16 Dec 2026: the photo showed in All employees and
 * nowhere else). The jobs a page reads carry the person's picture reference only when the reader
 * may read the person, and every circle before a name shows it.
 */

const SEEN = '01900000-0000-7000-8000-00000000a001';
const HIDDEN = '01900000-0000-7000-8000-00000000a002';
const NO_PHOTO = '01900000-0000-7000-8000-00000000a003';
const PHOTO = 'people-photo.01900000-0000-7000-8000-00000000f001';

const json = (body: unknown): Promise<Response> =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );

const jobs = {
  items: [
    {
      employmentId: 'e1',
      employmentNumber: 'EMP-1',
      personId: SEEN,
      personName: { en: 'Yazan Qudah', ar: 'يزن القضاة' },
      status: 'active',
    },
    // The reader may not read this person: no name, so no picture either.
    { employmentId: 'e2', employmentNumber: 'EMP-2', personId: HIDDEN, status: 'active' },
    {
      employmentId: 'e3',
      employmentNumber: 'EMP-3',
      personId: NO_PHOTO,
      personName: { en: 'Noa Salem' },
      status: 'ended',
    },
  ],
  total: 3,
};

const register = {
  items: [
    { personId: SEEN, photoDocumentId: PHOTO },
    { personId: HIDDEN, photoDocumentId: PHOTO },
    { personId: NO_PHOTO },
  ],
  total: 3,
};

const stubApi = (asked: string[]): void => {
  vi.stubGlobal('fetch', (input: string) => {
    asked.push(input);
    return json(input.includes('/people?') ? register : jobs);
  });
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('employee pictures across the admin website', () => {
  it('gives a job its picture only when the reader may read the person', async () => {
    const asked: string[] = [];
    stubApi(asked);
    const people = await jobPeople('en');
    expect(people.map((one) => [one.employmentId, one.personId, one.photo])).toEqual([
      ['e1', SEEN, PHOTO],
      ['e2', HIDDEN, undefined],
      ['e3', NO_PHOTO, undefined],
    ]);
    expect(asked.filter((path) => path.includes('/people?'))).toHaveLength(1);
  });

  it('reads no pictures for a caller that only names people in text', async () => {
    const asked: string[] = [];
    stubApi(asked);
    await jobPeople('en', { photos: false });
    expect(asked.some((path) => path.includes('/people?'))).toBe(false);
  });

  it('shows the picture in a table row, and initials when there is none', () => {
    const withPhoto = renderToStaticMarkup(
      <JobName
        employmentId="e1"
        job={{
          employmentId: 'e1',
          name: 'Yazan Qudah',
          number: 'EMP-1',
          ended: false,
          personId: SEEN,
          photo: PHOTO,
        }}
      />,
    );
    expect(withPhoto).toContain(
      `src="/people/${SEEN}/photo?v=01900000-0000-7000-8000-00000000f001"`,
    );
    expect(withPhoto).toContain('loading="lazy"');

    const without = renderToStaticMarkup(<PersonName name="Noa Salem" number="EMP-3" />);
    expect(without).not.toContain('<img');
    expect(without).toContain('N\u200cS');
  });

  it('asks for a picture only for a reference People wrote, and keeps Arabic initials apart', () => {
    expect(photoAddress(SEEN, 'document.123')).toBeUndefined();
    expect(photoAddress(undefined, PHOTO)).toBeUndefined();
    expect(initialsOf('يزن القضاة')).toBe('ي‌ق');
  });
});
