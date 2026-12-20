'use server';

import type { ShiftView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import { apiSend } from '../shell/api-write';
import { jobPeople } from '../shell/choices';
import { backOf } from '../shell/form-data';
import { refuse, report } from '../shell/form-result';
import { isLanguage } from '../shell/locale';

import { COMPANY_ZONE } from './exact';
import {
  gridRotaRowsOf,
  punchRowsOf,
  rotaRowsOf,
  type RotaRow,
  type RowProblem,
} from './import-rows';
import { readSheet, type SheetRows } from './sheet-read';

/**
 * The two imports on Shifts and rota (owner pick 10 Dec 2026, "Both"), as the signed-in person:
 * punches through Attendance's own bounded import (`attendance.import`), and rota days through
 * its one-day rota save (`attendance.roster.manage`). Neither adds a server rule: Attendance checks
 * every row as if typed, and refuses what the person may not do.
 *
 * The result says how many rows were saved, skipped (already there) and refused, and the first
 * row that could not be read, so HR can fix the file and import it again.
 */

const IMPORT_BATCH = 2000;
// A month grid is one row per person and day: 60 people for 31 days is 1,860 days.
const ROTA_LIMIT = 2000;
const ROTA_AT_ONCE = 10;

interface Imported {
  readonly created: number;
  readonly skipped: number;
  readonly failures: readonly unknown[];
}

const sheetOf = async (form: FormData): Promise<SheetRows | undefined> => {
  const file = form.get('file');
  if (!(file instanceof File)) return undefined;
  return readSheet(Buffer.from(await file.arrayBuffer()));
};

/** Employee number (any case) to job, for everyone the reader can see. */
const peopleByNumber = async (form: FormData): Promise<ReadonlyMap<string, string>> => {
  const asked = form.get('lang');
  const people = await jobPeople(
    isLanguage(typeof asked === 'string' ? asked : undefined) ? (asked as 'en' | 'ar') : 'en',
    { photos: false },
  );
  return new Map(
    people
      .filter((person) => person.number !== '')
      .map((person) => [person.number.trim().toLowerCase(), person.employmentId] as const),
  );
};

const firstRowOf = (problems: readonly RowProblem[]): number => problems[0]?.row ?? 0;

/** The result, naming the first row to fix when a row could not be read. */
const doneKey = (kind: 'punches' | 'rota', problems: readonly RowProblem[]): string =>
  `admin.attendanceImport.${kind}Done${problems.length > 0 ? 'FixRow' : ''}`;

export const importPunches = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const sheet = await sheetOf(form);
  if (sheet === undefined) return refuse(back, 'admin.attendanceImport.unreadable');
  const parsed = punchRowsOf(sheet, await peopleByNumber(form), COMPANY_ZONE);
  if (parsed === undefined) return refuse(back, 'admin.attendanceImport.notTemplate');
  let saved = 0;
  let skipped = 0;
  let failed = parsed.problems.length;
  for (let start = 0; start < parsed.rows.length; start += IMPORT_BATCH) {
    const outcome = await apiSend<Imported>('POST', '/attendance/imports', {
      sourceLabel: 'Excel template',
      rows: parsed.rows.slice(start, start + IMPORT_BATCH),
    });
    if (outcome.kind !== 'ok' || outcome.value === undefined) {
      if (outcome.kind === 'failed' && outcome.status === 403) {
        return refuse(back, 'admin.attendanceImport.notAllowed');
      }
      failed += Math.min(IMPORT_BATCH, parsed.rows.length - start);
      continue;
    }
    saved += outcome.value.created;
    skipped += outcome.value.skipped;
    failed += outcome.value.failures.length;
  }
  return report(back, failed > 0 ? 'danger' : 'success', doneKey('punches', parsed.problems), {
    saved,
    skipped,
    failed,
    firstRow: firstRowOf(parsed.problems),
  });
};

type RotaResult = 'saved' | 'skipped' | 'failed' | 'refused';

const saveRotaDay = async (row: RotaRow): Promise<RotaResult> => {
  const outcome = await apiSend('POST', '/attendance/roster', {
    employmentId: row.employmentId,
    onDate: row.onDate,
    kind: row.kind,
    ...(row.shiftId === undefined ? {} : { shiftId: row.shiftId }),
  });
  if (outcome.kind === 'ok') return 'saved';
  if (outcome.status === 409) return 'skipped';
  return outcome.status === 403 ? 'refused' : 'failed';
};

/** The rota rows, a few at a time, in order. */
const saveRota = async (rows: readonly RotaRow[]): Promise<readonly RotaResult[]> => {
  const results: RotaResult[] = [];
  for (let start = 0; start < rows.length; start += ROTA_AT_ONCE) {
    results.push(...(await Promise.all(rows.slice(start, start + ROTA_AT_ONCE).map(saveRotaDay))));
    if (results.includes('refused')) break;
  }
  return results;
};

export const importRota = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const sheet = await sheetOf(form);
  if (sheet === undefined) return refuse(back, 'admin.attendanceImport.unreadable');
  const shifts = (await apiRead<readonly ShiftView[]>('/attendance/shifts')) ?? [];
  // A shift is found by its code or by its name in either language, as HR typed it.
  const byCode = new Map(
    shifts.flatMap((shift) =>
      [shift.code, shift.name.en, shift.name.ar].map(
        (value) => [value.trim().toLowerCase(), shift.shiftId] as const,
      ),
    ),
  );
  const people = await peopleByNumber(form);
  // The template (one day a row) or the month grid HR already keeps (owner, 20 Dec 2026).
  const parsed = rotaRowsOf(sheet, people, byCode) ?? gridRotaRowsOf(sheet, people, byCode);
  if (parsed === undefined) return refuse(back, 'admin.attendanceImport.notTemplate');
  if (parsed.rows.length > ROTA_LIMIT) return refuse(back, 'admin.attendanceImport.tooMany');
  const results = await saveRota(parsed.rows);
  if (results.includes('refused')) return refuse(back, 'admin.attendanceImport.notAllowed');
  const count = (result: RotaResult): number => results.filter((one) => one === result).length;
  const failed = count('failed') + parsed.problems.length;
  return report(back, failed > 0 ? 'danger' : 'success', doneKey('rota', parsed.problems), {
    saved: count('saved'),
    skipped: count('skipped'),
    failed,
    firstRow: firstRowOf(parsed.problems),
  });
};
