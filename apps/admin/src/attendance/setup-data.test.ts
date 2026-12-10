import { describe, expect, it } from 'vitest';
import type { RosterEntryView, ShiftView } from '@work/attendance/contracts';

import {
  loadSetupList,
  pageOf,
  rosterShown,
  setupCounts,
  setupHref,
  shiftsShown,
} from './setup-data';

const shift = (code: string, en: string, status: string, kind: ShiftView['kind']): ShiftView => ({
  shiftId: code,
  code,
  name: { en, ar: en },
  kind,
  startLocal: '08:00',
  endLocal: '16:00',
  crossesMidnight: false,
  expectedMinutes: 480,
  graceInMinutes: 10,
  graceOutMinutes: 0,
  status,
  versionNumber: 1,
  version: 1,
});

const entry = (
  id: string,
  employmentId: string,
  onDate: string,
  kind: string,
): RosterEntryView => ({
  rosterEntryId: id,
  employmentId,
  onDate,
  kind,
  version: 1,
});

describe('Shifts and rota lists', () => {
  const shifts = [
    shift('night-1', 'Night', 'published', 'night'),
    shift('morning-1', 'Morning', 'published', 'fixed'),
    shift('late-1', 'Late', 'draft', 'fixed'),
  ];

  it('filters shifts by words, status and type, by name', () => {
    expect(shiftsShown(shifts, {}, 'en').map((one) => one.code)).toEqual([
      'late-1',
      'morning-1',
      'night-1',
    ]);
    expect(shiftsShown(shifts, { q: 'MORN' }, 'en').map((one) => one.code)).toEqual(['morning-1']);
    expect(shiftsShown(shifts, { status: 'published', kind: 'fixed' }, 'en')).toHaveLength(1);
  });

  it('lists rota days newest first, by person and kind', () => {
    const roster = [
      entry('a', 'job-1', '2026-12-01', 'shift'),
      entry('b', 'job-2', '2026-12-03', 'rest'),
      entry('c', 'job-1', '2026-12-02', 'rest'),
    ];
    expect(rosterShown(roster, {}).map((one) => one.rosterEntryId)).toEqual(['b', 'c', 'a']);
    expect(rosterShown(roster, { employmentId: 'job-1', rosterKind: 'rest' })).toHaveLength(1);
    expect(setupCounts(shifts, [], roster)).toEqual({
      shifts: 2,
      rotas: 0,
      rotaDays: 3,
      people: 2,
    });
  });

  it('pages ten at a time and keeps the part and filters in the address', () => {
    const paged = pageOf(
      Array.from({ length: 23 }, (_, index) => index),
      3,
    );
    expect(paged.rows).toEqual([20, 21, 22]);
    expect(paged.position.pages).toBe(3);
    expect(setupHref('ar', 'rota', { rosterKind: 'rest' }, 2)).toBe(
      '/attendance?view=setup&part=rota&rosterKind=rest&page=2&lang=ar',
    );
    const values: Record<string, string> = { part: 'rota', employmentId: 'job-1', q: 'x' };
    expect(loadSetupList((name) => values[name])).toEqual({
      part: 'rota',
      filters: { employmentId: 'job-1' },
      page: 1,
    });
  });
});
