import { describe, expect, it } from 'vitest';

import { writeXlsx } from '../reports/xlsx';

import { codeOf } from './definition-codes';
import { gridRotaRowsOf, punchRowsOf, rotaRowsOf } from './import-rows';
import { templateOf } from './import-template';
import { excelDate, excelTime, readSheet } from './sheet-read';

const people = new Map([['emp-2026-000001', 'job-1']]);

const filled = (kind: 'punches' | 'rota', rows: readonly (readonly string[])[]): Buffer => {
  const book = templateOf(kind, 'en');
  if (book === undefined) throw new Error('no template');
  const [sheet] = book.sheets;
  if (sheet === undefined) throw new Error('no sheet');
  return Buffer.from(
    writeXlsx({
      ...book,
      sheets: [{ ...sheet, rows: rows.map((cells) => cells.map((cell) => cell)) }],
    }),
  );
};

describe('attendance imports', () => {
  it('reads a filled clock-in template back into punches in Amman time', () => {
    const sheet = readSheet(
      filled('punches', [
        ['EMP-2026-000001', '2026-12-10', '08:05', 'In'],
        ['EMP-2026-000001', '10/12/2026', '16:30', 'out'],
        ['EMP-2026-999999', '2026-12-10', '08:00', 'In'],
      ]),
    );
    expect(sheet).toBeDefined();
    const parsed = punchRowsOf(sheet ?? [], people, 'Asia/Amman');
    expect(parsed?.rows.map((row) => [row.kind, row.reportedAt.toISOString()])).toEqual([
      ['clock_in', '2026-12-10T05:05:00.000Z'],
      ['clock_out', '2026-12-10T13:30:00.000Z'],
    ]);
    expect(parsed?.problems).toHaveLength(1);
    expect(parsed?.problems[0]?.problem).toBe('unknownPerson');
  });

  it('reads rota days by shift code or name, and rest days in Arabic', () => {
    const sheet = readSheet(
      Buffer.from(
        'Employee number,Date,Shift or day\nEMP-2026-000001,2026-12-13,Morning\nEMP-2026-000001,2026-12-14,راحة\nEMP-2026-000001,2026-12-15,Nope\n',
      ),
    );
    const parsed = rotaRowsOf(sheet ?? [], people, new Map([['morning', 'shift-1']]));
    expect(parsed?.rows).toEqual([
      { row: 2, employmentId: 'job-1', onDate: '2026-12-13', kind: 'shift', shiftId: 'shift-1' },
      { row: 3, employmentId: 'job-1', onDate: '2026-12-14', kind: 'rest' },
    ]);
    expect(parsed?.problems).toEqual([{ row: 4, problem: 'unknownShift' }]);
  });

  it('reads the month grid HR keeps: code, month, year, then Day, Night or Off per day', () => {
    const days = Array.from({ length: 31 }, (_, index) => String(index + 1)).join(',');
    const sheet = readSheet(
      Buffer.from(
        `code,month,year,${days}\n` +
          `EMP-2026-000001,Nov,2026,Day,Night,Off${',Day'.repeat(28)}\n` +
          `EMP-2026-000001,12,2026,Evening\n`,
      ),
    );
    const shifts = new Map([
      ['day', 'shift-day'],
      ['night', 'shift-night'],
    ]);
    expect(rotaRowsOf(sheet ?? [], people, shifts)).toBeUndefined();
    const parsed = gridRotaRowsOf(sheet ?? [], people, shifts);
    // November has 30 days: the 31st column is skipped, not refused.
    expect(parsed?.rows).toHaveLength(30);
    expect(parsed?.rows.slice(0, 3)).toEqual([
      { row: 2, employmentId: 'job-1', onDate: '2026-11-01', kind: 'shift', shiftId: 'shift-day' },
      {
        row: 2,
        employmentId: 'job-1',
        onDate: '2026-11-02',
        kind: 'shift',
        shiftId: 'shift-night',
      },
      { row: 2, employmentId: 'job-1', onDate: '2026-11-03', kind: 'rest' },
    ]);
    expect(parsed?.problems).toEqual([{ row: 3, problem: 'unknownShift' }]);
  });

  it('refuses a sheet that is not the template', () => {
    const sheet = readSheet(Buffer.from('Name,When\nA,B\n'));
    expect(punchRowsOf(sheet ?? [], people, 'Asia/Amman')).toBeUndefined();
  });

  it('reads Excel dates and times in the usual shapes', () => {
    expect(excelDate('46001')).toBe('2025-12-10');
    expect(excelDate('2026-02-30')).toBeUndefined();
    expect(excelTime('8:05')).toBe('08:05');
    expect(excelTime('0.5')).toBe('12:00');
    expect(excelTime('25:10')).toBeUndefined();
    expect(excelDate('31/12/2026')).toBe('2026-12-31');
  });

  it('makes a code Attendance accepts from any name', () => {
    expect(codeOf('Morning shift (A)', 'ab12cd')).toBe('morning-shift-a-ab12cd');
    expect(codeOf('الوردية', 'ab12cd')).toBe('item-ab12cd');
  });
});
