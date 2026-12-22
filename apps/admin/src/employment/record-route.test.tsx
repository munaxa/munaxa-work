import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PERSON_TABS } from '../people/person-tabs';
import personPage from '../app/people/[personId]/page';
import jobAddress from '../app/employment/[employmentId]/page';

import {
  aBalance,
  aCareerSummary,
  aClearance,
  aContract,
  aDocument,
  aLeaveType,
  aLearningHistory,
  aProfile,
  aReportingLine,
  aViolation,
  anAssignment,
  anAttendanceDay,
  anEmployment,
  anIssuedLetter,
} from './record.fixture';
import { translator as adminTranslator } from '../shell/locale';

/** H-3: a screen nobody could read now says why, in the shell's own words. */
const unescaped = (markup: string): string => markup.replaceAll('&#x27;', "'");

/**
 * The record route, end to end: a request in, twelve module responses, and the HTML a browser gets.
 *
 * The section suites prove each section renders what a module returned. Only this proves the whole
 * route works — that the parameters are read, that the employment is resolved before anything else
 * is asked, that twelve answers reach the twelve sections that consume them without one landing
 * under another's heading, and that direction follows language on the element that wraps all of it.
 *
 * `fetch` is stubbed and nothing else is. The components, the catalogues, the composition layer and
 * the page are all the real ones.
 */

const BASE = 'http://127.0.0.1:3000/api/v1';
const EMPLOYMENT_ID = '01900000-0000-7000-8000-00000000e001';

/**
 * What each module answers, as a table rather than a ladder.
 *
 * A table because the ladder it replaced was thirteen branches in one function. It is matched **in
 * order**, and the order carries meaning: an employment's child collections are listed before the
 * employment itself, because `/employments/:id/contracts` starts with `/employments/` too.
 * Anything not named here is a 404, which the record renders as a withheld section.
 */
const ANSWERS: readonly (readonly [string, () => unknown])[] = [
  // A bare array, as the Employment controllers answer: the page shape these used to be given here
  // hid that the record read `.items` of an array and showed both sections as withheld.
  ['/assignments', () => [anAssignment()]],
  ['/reporting-lines', () => [aReportingLine()]],
  ['/contracts', () => [aContract()]],
  [
    '/employments/',
    () => ({ asOf: '2026-03-15T00:00:00.000Z', employment: anEmployment(), assignments: [] }),
  ],
  ['/employments', () => ({ items: [anEmployment()] })],
  ['/people/', aProfile],
  ['/documents', () => ({ items: [aDocument()] })],
  ['/letters/issued', () => ({ items: [anIssuedLetter()] })],
  ['/leave/balances', () => ({ items: [aBalance()] })],
  ['/leave/types', () => ({ items: [aLeaveType()] })],
  ['/attendance/days', () => ({ items: [anAttendanceDay()] })],
  ['/career/summary', aCareerSummary],
  ['/learning/history', aLearningHistory],
  ['/relations/violations', () => ({ items: [aViolation()] })],
  ['/assets/custody/clearance', aClearance],
];

const answerFor = (path: string): unknown =>
  ANSWERS.find(([prefix]) => path.startsWith(prefix) || path.endsWith(prefix))?.[1]();

const answerEverything = (): void => {
  vi.stubGlobal('fetch', (input: string) => {
    const body = answerFor((input.slice(BASE.length).split('?')[0] ?? '').toString());

    return Promise.resolve(
      body === undefined
        ? new Response('', { status: 404 })
        : new Response(JSON.stringify(body), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
    );
  });
};

const PERSON_ID = anEmployment().personId;

/** The job's record is on the person's one page since 22 Dec 2026, a tab at a time. */
const render = async (lang?: string, tab?: string): Promise<string> =>
  renderToStaticMarkup(
    (await personPage({
      params: Promise.resolve({ personId: PERSON_ID }),
      searchParams: Promise.resolve({
        ...(lang === undefined ? {} : { lang }),
        ...(tab === undefined ? {} : { tab }),
      }),
    })) as ReactNode,
  );

/** The profile is in tabs since the redesign (step 4); every tab together is the whole record. */
const renderEveryTab = async (): Promise<string> =>
  (await Promise.all(PERSON_TABS.map((tab) => render(undefined, tab)))).join('');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the employee record route', () => {
  it('puts one value from every module on the profile, across its tabs', async () => {
    answerEverything();

    const markup = await renderEveryTab();

    for (const value of [
      'Layla Haddad', // people
      'EMP-000417', // employment
      '2021-03-01', // employment — the contract and the placement
      'Signed contract', // documents
      'LTR-2026-000091', // letters
      '7200', // leave — available minutes
      '2026-08-20', // attendance
      '11', // learning — completed courses
      'LATENESS', // relations
      'LT-00841', // assets — the tag, not an identifier
      '194', // assets — days outstanding
      'Annual leave', // leave — the tenant's own type name
    ]) {
      expect([value, markup.includes(value)]).toEqual([value, true]);
    }
  });

  it('opens left to right in English and right to left in Arabic', async () => {
    answerEverything();

    expect(await render()).toContain('dir="ltr"');

    answerEverything();

    const arabic = await render('ar');

    expect(arabic).toContain('dir="rtl"');
    expect(arabic).toContain('lang="ar"');
    // The Arabic legal name, not the English one falling through.
    expect(arabic).toContain('ليلى حداد');
  });

  it('says once that the person could not be read, rather than under every heading', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 401 })));

    const markup = await render();

    expect(markup.split('This section was withheld').length - 1).toBe(0);
    expect(unescaped(markup)).toContain(adminTranslator('en')('admin.access.signedOut.title'));
  });

  it('answers not found for a person People does not know', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })));

    await expect(render()).rejects.toThrow();
  });
});

/** Next's redirect and not-found are thrown errors whose `digest` says where they lead. */
const digestOf = async (page: Promise<unknown>): Promise<string> => {
  const thrown: unknown = await page.then(
    () => undefined,
    (error: unknown) => error,
  );
  return String((thrown as { readonly digest?: unknown } | undefined)?.digest);
};

describe("a job's old address", () => {
  it("opens the person's page on the tab that holds what was asked for", async () => {
    answerEverything();

    const redirect = jobAddress({
      params: Promise.resolve({ employmentId: EMPLOYMENT_ID }),
      searchParams: Promise.resolve({ tab: 'growth', lang: 'ar' }),
    });

    expect(await digestOf(redirect)).toContain(`/people/${PERSON_ID}?lang=ar&tab=more`);
  });

  it('is not found, and names nobody, when the job cannot be read', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (input: string) => {
      asked.push(input);
      return Promise.resolve(new Response('', { status: 401 }));
    });

    expect(
      await digestOf(
        jobAddress({
          params: Promise.resolve({ employmentId: EMPLOYMENT_ID }),
          searchParams: Promise.resolve({}),
        }),
      ),
    ).toContain('404');
    expect(asked.filter((url) => !url.endsWith('/session/me'))).toEqual([
      `${BASE}/employments/${EMPLOYMENT_ID}`,
    ]);
  });
});

describe('the employee profile tabs', () => {
  it("shows only the chosen tab, and links every tab with the reader's language", async () => {
    answerEverything();

    const leave = await render(undefined, 'leave');

    expect(leave).toContain('Annual leave');
    expect(leave).not.toContain('LT-00841');
    for (const tab of PERSON_TABS.filter((one) => one !== 'personal')) {
      expect(leave).toContain(`lang=en&amp;tab=${tab}`);
    }
    expect(leave).toContain('aria-current="page"');
  });
});
