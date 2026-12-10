import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AttendanceDashboardView, AttendanceExceptionView } from '@work/attendance/contracts';

import { attendanceTranslator } from './locale';
import { lateOnce, tileOf } from './overview-data';
import { FixThese } from './overview-fix';
import { TileList } from './overview-people';
import { OverviewTiles, overviewHref, tileSpecs } from './overview-tiles';

/**
 * The Overview of the owner's 10 Dec 2026 mockup: tiles that open their people, page numbers on
 * "Fix these", and none of the mockup's impossible figures ("Late 400%" for one person expected).
 */

const t = attendanceTranslator('en');

const dashboard = (over: Partial<AttendanceDashboardView> = {}): AttendanceDashboardView => ({
  onDate: '2026-12-10',
  expected: 1,
  present: 1,
  absencePendingExplanation: 0,
  late: 1,
  openExceptions: 3,
  awaitingRecalculation: 0,
  missedPunches: 2,
  ...over,
});

const exception = (
  id: string,
  over: Partial<AttendanceExceptionView> = {},
): AttendanceExceptionView => ({
  exceptionId: id,
  attendanceDayId: 'day-1',
  employmentId: 'job-1',
  attendanceDate: '2026-12-10',
  kind: 'late_arrival',
  severity: 'warning',
  state: 'open',
  minutes: 60,
  version: 1,
  ...over,
});

describe('the Overview tiles', () => {
  it('never shows a share above 100%', () => {
    const late = tileSpecs(t, dashboard({ late: 4 })).find((spec) => spec.key === 'late');
    expect(late?.hint).toBe('100%');
  });

  it('opens each tile on the same day, and closes the one already open', () => {
    const markup = renderToStaticMarkup(
      <OverviewTiles
        t={t}
        language="en"
        dashboard={dashboard()}
        date="2026-12-09"
        today="2026-12-10"
        open="late"
      />,
    );
    expect(markup).toContain(
      'href="/attendance?view=overview&amp;date=2026-12-09&amp;show=absent&amp;lang=en#tile-list"',
    );
    expect(markup).toContain('href="/attendance?view=overview&amp;date=2026-12-09&amp;lang=en"');
    expect(markup).toContain('aria-expanded="true"');
  });

  it('reads only tiles it knows from the address', () => {
    expect(tileOf('late')).toBe('late');
    expect(tileOf('everyone')).toBeUndefined();
    expect(overviewHref('ar', '2026-12-10', '2026-12-10', undefined)).toBe(
      '/attendance?view=overview&lang=ar',
    );
  });
});

describe('the people behind a tile', () => {
  it('counts a late day once, however many recalculations superseded it', () => {
    const found = lateOnce([
      exception('a', { state: 'superseded' }),
      exception('b', { state: 'superseded' }),
      exception('c'),
      exception('d'),
    ]);
    expect(found.map((one) => one.exceptionId)).toEqual(['c']);
  });

  it('lists the people with their day, ten a page', () => {
    const people = Array.from({ length: 12 }, (_, index) => ({
      key: `k${String(index)}`,
      employmentId: 'job-1',
      attendanceDate: '2026-12-10',
      kind: 'late_arrival' as const,
      minutes: 60,
    }));
    const markup = renderToStaticMarkup(
      <TileList
        t={t}
        language="en"
        jobs={
          new Map([
            [
              'job-1',
              {
                employmentId: 'job-1',
                name: 'Yazan Qudah',
                number: 'EMP-2021-000004',
                ended: false,
              },
            ],
          ])
        }
        tile="late"
        people={people}
        date="2026-12-10"
        today="2026-12-10"
        page={2}
      />,
    );
    expect(markup).toContain('Late on Thu, 10 Dec 2026');
    expect(markup).toContain('Yazan Qudah');
    expect(markup).toContain('Showing 11–12 of 12');
    expect(markup.match(/Open day/g)?.length).toBe(2);
  });
});

describe('Fix these', () => {
  it('pages through the open exceptions with page numbers', () => {
    const markup = renderToStaticMarkup(
      <FixThese
        t={t}
        language="en"
        jobs={new Map()}
        fix={{
          items: [exception('a')],
          position: { page: 2, pages: 12, from: 11, to: 20, total: 116 },
        }}
        pageHref={(page) => `/attendance?view=overview&fixPage=${String(page)}&lang=en#fix-these`}
      />,
    );
    expect(markup).toContain('All 116 exceptions');
    expect(markup).toContain('Showing 11–20 of 116');
    expect(markup).toContain('fixPage=12');
    expect(markup).toContain('aria-current="page"');
  });
});
