import { existsSync } from 'node:fs';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import attendancePage from '../app/attendance/page';
import dayPage from '../app/attendance/days/[employmentId]/[attendanceDate]/page';
import dayNotFound from '../app/attendance/days/[employmentId]/[attendanceDate]/not-found';
import { DESTINATIONS, isCurrent } from '../shell/navigation';

import { attendanceTranslator } from './locale';
import { EMPLOYMENT_A, ON_DATE, aDayDetail, aFullRegister, aSnapshot } from './attendance.fixture';
import { translator as adminTranslator } from '../shell/locale';

/** H-3: a screen nobody could read now says why, in the shell's own words. */
const unescaped = (markup: string): string => markup.replaceAll('&#x27;', "'");

/**
 * Both routes, end to end: a request in, Attendance's answers, and the HTML a browser gets.
 *
 * The section suites prove each region renders what the module returned. Only this proves the
 * routes work — that both parameters are read, that the day is resolved before anything else is
 * asked, that a missing day is a 404 while a refused one is not, and that direction follows
 * language on the element wrapping all of it.
 */

const BASE = 'http://127.0.0.1:3000/api/v1';

const en = attendanceTranslator('en');

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const register = aFullRegister();
const detail = aDayDetail();

const ANSWERS: readonly (readonly [string, () => unknown])[] = [
  ['/attendance/dashboard', () => register.dashboard],
  ['/attendance/reconciliation', () => register.reconciliation],
  [`/attendance/days/${EMPLOYMENT_A}/${ON_DATE}`, aSnapshot],
  ['/attendance/days', () => register.days],
  ['/attendance/exceptions', () => register.exceptions],
  ['/attendance/corrections', () => detail.corrections],
  ['/attendance/roster', () => register.roster],
  ['/attendance/shifts', () => register.shifts],
  ['/attendance/schedules', () => register.schedules],
  ['/employments/', () => ({ employment: detail.employment, assignments: [] })],
];

const answerEverything = (): void => {
  vi.stubGlobal('fetch', (input: string) => {
    const path = input.slice(BASE.length).split('?')[0] ?? '';
    const hit = ANSWERS.find(([fragment]) => path.startsWith(fragment));

    return Promise.resolve(hit === undefined ? new Response('', { status: 404 }) : json(hit[1]()));
  });
};

const answerWith = (status: number): void => {
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status })));
};

const markupOf = (node: ReactNode): string => renderToStaticMarkup(node);

const attendance = async (lang?: string, view?: string): Promise<string> =>
  markupOf(
    (await attendancePage({
      searchParams: Promise.resolve({
        ...(lang === undefined ? {} : { lang }),
        ...(view === undefined ? {} : { view }),
      }),
    })) as ReactNode,
  );

const day = async (lang?: string, tab?: string): Promise<string> =>
  markupOf(
    (await dayPage({
      params: Promise.resolve({ employmentId: EMPLOYMENT_A, attendanceDate: ON_DATE }),
      searchParams: Promise.resolve({
        ...(lang === undefined ? {} : { lang }),
        ...(tab === undefined ? {} : { tab }),
      }),
    })) as ReactNode,
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the attendance register route', () => {
  it('opens on the counts and the exception queue, with the definitions one view away', async () => {
    answerEverything();

    const markup = await attendance();

    expect(markup).toContain('412');
    expect(markup).toContain(en('attendance.exception.late_arrival'));
    expect(markup).not.toContain('Day shift A');
    expect(markup).toContain('/attendance?view=setup&amp;lang=en');
    expect(markup).toContain(`/attendance/days/${EMPLOYMENT_A}/${ON_DATE}?lang=en`);
    expect(markup).toContain('dir="ltr"');
    expect(await attendance('en', 'setup')).toContain('Day shift A');
  });

  it('opens on the Overview: the tiles, the last seven days, the day and the exceptions', async () => {
    answerEverything();

    const markup = await attendance();

    expect(markup).toContain(en('admin.attendanceOverview.week'));
    expect(markup).toContain(en('admin.attendanceOverview.theDay'));
    expect(markup).toContain(en('admin.attendanceOverview.whatHappened'));
    // Seven days on the line, each one the dashboard's own answer for that date.
    expect(markup.match(/class="work-chart-dot"/g)?.length).toBe(7);
    // Every tile opens its people (owner, 10 Dec 2026).
    expect(markup).toContain('show=late');
    expect(markup).toContain('aria-label="Choose a day"');
    expect(markup).toContain('/attendance?view=exceptions&amp;lang=en');
  });

  it('looks back at an earlier day, and never past today', async () => {
    answerEverything();

    const earlier = markupOf(
      (await attendancePage({
        searchParams: Promise.resolve({ date: '2026-01-05' }),
      })) as ReactNode,
    );
    const future = markupOf(
      (await attendancePage({
        searchParams: Promise.resolve({ date: '2999-01-01' }),
      })) as ReactNode,
    );

    expect(earlier).toContain('Mon, 5 Jan 2026');
    expect(earlier).toContain('date=2026-01-06');
    expect(future).not.toContain('2999');
  });

  it('renders right to left in Arabic, and switches the language with it', async () => {
    answerEverything();

    const markup = await attendance('ar', 'setup');

    expect(markup).toContain('dir="rtl"');
    expect(markup).toContain('lang="ar"');
    expect(markup).toContain('الوردية الصباحية أ');
  });

  it('says the refusal once, never that no attendance was recorded', async () => {
    answerWith(401);

    const markup = await attendance();

    expect(unescaped(markup)).toContain(adminTranslator('en')('admin.access.signedOut.title'));
    expect(markup).not.toContain(en('attendance.label.noDays'));
  });

  it('is reachable from the shell, and the day route keeps it current', () => {
    const destination = DESTINATIONS.find((entry) => entry.key === 'attendance');

    expect(destination?.href).toBe('/attendance');
    if (destination === undefined) return;
    expect(isCurrent(destination, `/attendance/days/${EMPLOYMENT_A}/${ON_DATE}`)).toBe(true);
    expect(isCurrent(destination, '/leave')).toBe(false);
  });

  /**
   * Redesign step 3: the register offers "Recalculate now", a form, and a loading boundary above a
   * page with a form drops the redirect back to it (Next 15.5). So the register has none.
   */
  it('has no loading boundary, because it posts a form', () => {
    expect(existsSync('src/app/attendance/loading.tsx')).toBe(false);
  });
});

describe('the attendance day route', () => {
  it('resolves one day from both parameters and renders its evidence', async () => {
    answerEverything();

    // The owner's pick (22 Dec 2026): the worked time on the big card, the rest under folder tabs.
    const markup = await day();
    const figures = await day(undefined, 'figures');
    const history = await day(undefined, 'history');

    expect(markup).toContain('7 h 46 min');
    expect(markup).toContain('Layla Haddad');
    expect(figures).toContain('466 min');
    expect(figures).toContain(en('attendance.exception.late_arrival'));
    expect(history).toContain(en('attendance.label.replaced'));
    expect(history).toContain('TERM-04');
  });

  /**
   * The distinction the loader exists to keep, proved through the route.
   *
   * A 404 throws Next's not-found; a 403 does not, and renders the withheld state instead of
   * telling a caller who merely lacks a permission that the day does not exist.
   */
  it('throws not-found for a missing day and renders withheld for a refused one', async () => {
    answerWith(404);
    await expect(day()).rejects.toThrow();

    answerWith(403);
    const markup = await day();

    expect(markup).toContain(en('admin.notice.sectionWithheld'));
    expect(markup).not.toContain(en('attendance.label.dayNotFound'));
  });

  it('offers a way back and names the day when there is genuinely none', () => {
    const markup = markupOf(dayNotFound());

    expect(markup).toContain(en('attendance.label.dayNotFound'));
    expect(markup).toContain('href="/attendance"');
  });

  it('renders right to left in Arabic', async () => {
    answerEverything();

    const markup = await day('ar');

    expect(markup).toContain('dir="rtl"');
    expect(markup).toContain('lang="ar"');
  });
});
