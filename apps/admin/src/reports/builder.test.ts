import { describe, expect, it } from 'vitest';

import { REPORTS, reportById } from './catalogue';
import { occasionsOf } from './people-more-reports';
import { columnKeysOf } from './report-columns';
import { matching } from './report-list';
import { parseRequest } from './request';
import { translator } from '../shell/locale';

/**
 * The report builder (owner, 13 Dec 2026): one list with a search, the chosen report's choices,
 * the columns the file holds, a leave-type choice, and the dates the birthday report counts.
 */

const TYPE = '3d4e5f60-7182-493a-8bcd-2e3f4a5b6c7d';
const today = '2026-12-13';

describe('the report builder', () => {
  it('names every column it previews, in English and Arabic', () => {
    for (const language of ['en', 'ar'] as const) {
      const t = translator(language);
      for (const report of REPORTS) {
        const keys = columnKeysOf(report.id);
        expect(keys.length).toBeGreaterThan(1);
        for (const key of keys) {
          expect(t(`admin.reports.column.${key}`), `${report.id}.${key}`).not.toContain(
            'admin.reports',
          );
        }
      }
    }
  });

  it('finds reports by any word of their title or description', () => {
    const t = translator('en');
    expect(matching(t, REPORTS, '').length).toBe(REPORTS.length);
    expect(matching(t, REPORTS, 'loans').map((r) => r.id)).toEqual(['loans-outstanding']);
    expect(matching(t, REPORTS, 'BIRTHDAYS').map((r) => r.id)).toEqual(['birthdays']);
    expect(matching(t, REPORTS, 'nothing like this')).toEqual([]);
  });

  it('takes a leave type only on the leave reports, and only as an identifier', () => {
    const taken = reportById('leave-taken');
    expect(
      parseRequest(taken, { from: '2026-12-01', to: today, leaveType: TYPE }, today),
    ).toMatchObject({ kind: 'ok', leaveTypeId: TYPE });
    expect(
      parseRequest(taken, { from: '2026-12-01', to: today, leaveType: 'annual' }, today),
    ).not.toHaveProperty('leaveTypeId');
    expect(
      parseRequest(
        reportById('absence'),
        { from: '2026-12-01', to: today, leaveType: TYPE },
        today,
      ),
    ).not.toHaveProperty('leaveTypeId');
  });
});

describe('birthdays and work anniversaries', () => {
  it('finds each date that comes round inside the window, with the years it has been', () => {
    expect(occasionsOf('1990-12-20', '2026-12-13', '2027-03-13')).toEqual([
      { date: '2026-12-20', years: 36 },
    ]);
    expect(occasionsOf('2020-01-05', '2026-12-13', '2027-03-13')).toEqual([
      { date: '2027-01-05', years: 7 },
    ]);
    expect(occasionsOf('2026-12-15', '2026-12-13', '2027-03-13')).toEqual([]);
    expect(occasionsOf(undefined, '2026-12-13', '2027-03-13')).toEqual([]);
  });

  it('keeps 29 February on 28 February in other years', () => {
    expect(occasionsOf('2000-02-29', '2027-01-01', '2027-03-31')).toEqual([
      { date: '2027-02-28', years: 27 },
    ]);
  });
});
