'use server';

import type { ScheduleView, ShiftView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, bilingual, many, optionalNumber, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

import { codeOf } from './definition-codes';
import { COMPANY_ZONE } from './exact';

/**
 * New shift and New rota on Shifts and rota (owner pick 10 Dec 2026, "Build both forms"), as the
 * signed-in person through Attendance's own commands: a shift is defined, given its work (and
 * unpaid break) segments and published; a rota (a schedule) is defined, given a shift on each
 * working day of its cycle, published, and the chosen people put on it from a date. Attendance
 * checks every step and refuses what the person may not do (`attendance.schedule.manage`,
 * `attendance.schedule.publish`).
 *
 * A code is made from the English name, so nobody has to invent one; a clash gets a short suffix.
 */

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/u;
const KINDS = new Set(['fixed', 'flexible', 'night']);

const suffix = (): string => crypto.randomUUID().slice(0, 6);

const versionOfShift = async (shiftId: string): Promise<number> =>
  (await apiRead<readonly ShiftView[]>('/attendance/shifts'))?.find(
    (shift) => shift.shiftId === shiftId,
  )?.version ?? 1;

const versionOfSchedule = async (scheduleId: string): Promise<number> =>
  (await apiRead<readonly ScheduleView[]>('/attendance/schedules'))?.find(
    (schedule) => schedule.scheduleId === scheduleId,
  )?.version ?? 1;

/** The work and break segments: one span, or work-break-work around an unpaid break. */
const segmentsOf = (
  start: string,
  end: string,
  breakStart: string,
  breakEnd: string,
): readonly { kind: 'work' | 'break'; startLocal: string; endLocal: string; paid?: boolean }[] =>
  CLOCK.test(breakStart) && CLOCK.test(breakEnd)
    ? [
        { kind: 'work', startLocal: start, endLocal: breakStart },
        { kind: 'break', startLocal: breakStart, endLocal: breakEnd, paid: false },
        { kind: 'work', startLocal: breakEnd, endLocal: end },
      ]
    : [{ kind: 'work', startLocal: start, endLocal: end }];

interface ShiftInput {
  readonly name: { en: string; ar: string };
  readonly kind: string;
  readonly start: string;
  readonly end: string;
}

/** The shift as typed, or undefined when a name, the type or a time is missing. */
const shiftInputOf = (form: FormData): ShiftInput | undefined => {
  const input = {
    name: bilingual(form, 'name'),
    kind: text(form, 'kind'),
    start: text(form, 'startLocal'),
    end: text(form, 'endLocal'),
  };
  const named = input.name.en !== '' && input.name.ar !== '';
  const timed = CLOCK.test(input.start) && CLOCK.test(input.end);
  return named && timed && KINDS.has(input.kind) ? input : undefined;
};

/** Sends each body in order and stops at the first refusal. */
const sendAll = async (path: string, bodies: readonly object[]): Promise<WriteOutcome> => {
  for (const body of bodies) {
    const sent = await apiSend('POST', path, body);
    if (sent.kind !== 'ok') return sent;
  }
  return { kind: 'ok', value: undefined };
};

export const createShift = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const input = shiftInputOf(form);
  if (input === undefined) return refuse(back, 'admin.shiftForm.incomplete');
  const defined = await apiSend<{ readonly shiftId: string }>('POST', '/attendance/shifts', {
    code: codeOf(input.name.en, suffix()),
    name: input.name,
    kind: input.kind,
    startLocal: input.start,
    endLocal: input.end,
    graceInMinutes: optionalNumber(form, 'graceInMinutes') ?? 0,
    graceOutMinutes: optionalNumber(form, 'graceOutMinutes') ?? 0,
  });
  if (defined.kind !== 'ok' || defined.value === undefined) {
    return finish(defined, back, 'admin.shiftForm.saved');
  }
  const path = `/attendance/shifts/${encodeURIComponent(defined.value.shiftId)}`;
  const segments = segmentsOf(
    input.start,
    input.end,
    text(form, 'breakStart'),
    text(form, 'breakEnd'),
  );
  const added = await sendAll(
    `${path}/segments`,
    segments.map((piece, index) => ({ sequence: index + 1, ...piece })),
  );
  if (added.kind !== 'ok') return finish(added, back, 'admin.shiftForm.saved');
  const published = await apiSend('POST', `${path}/publication`, {
    expectedVersion: await versionOfShift(defined.value.shiftId),
  });
  const done = `/attendance?view=setup&lang=${text(form, 'lang') || 'en'}`;
  return finish(published, done, 'admin.shiftForm.saved', done);
};

/** Each day of the cycle's shift, from `day.<n>` fields; an empty day is a rest day. */
const placementsOf = (
  form: FormData,
  days: number,
): readonly { cyclePosition: number; shiftId: string }[] =>
  Array.from({ length: days }, (_, position) => ({
    cyclePosition: position,
    shiftId: text(form, `day.${String(position)}`),
  })).filter((placement) => placement.shiftId !== '');

const assignAll = async (
  scheduleId: string,
  people: readonly string[],
  from: string,
): Promise<boolean> => {
  for (const employmentId of people) {
    const assigned = await apiSend(
      'POST',
      `/attendance/schedules/${encodeURIComponent(scheduleId)}/assignments`,
      { employmentId, effectiveFrom: from },
    );
    if (assigned.kind !== 'ok') return false;
  }
  return true;
};

interface RotaInput {
  readonly name: { en: string; ar: string };
  readonly days: number;
  readonly anchor: string;
  readonly placements: readonly { cyclePosition: number; shiftId: string }[];
}

/** The rota as typed, or undefined when a name, the start date or every day's shift is missing. */
const rotaInputOf = (form: FormData): RotaInput | undefined => {
  const days = optionalNumber(form, 'cycleLengthDays') ?? 0;
  const input = {
    name: bilingual(form, 'name'),
    days,
    anchor: text(form, 'cycleAnchorDate'),
    placements: days >= 1 && days <= 28 ? placementsOf(form, days) : [],
  };
  const named = input.name.en !== '' && input.name.ar !== '';
  const dated = /^\d{4}-\d{2}-\d{2}$/u.test(input.anchor);
  return named && dated && input.placements.length > 0 ? input : undefined;
};

export const createRota = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const input = rotaInputOf(form);
  if (input === undefined) return refuse(back, 'admin.rotaForm.incomplete');
  const defined = await apiSend<{ readonly scheduleId: string }>('POST', '/attendance/schedules', {
    code: codeOf(input.name.en, suffix()),
    name: input.name,
    zone: COMPANY_ZONE,
    cycleLengthDays: input.days,
    cycleAnchorDate: input.anchor,
  });
  if (defined.kind !== 'ok' || defined.value === undefined) {
    return finish(defined, back, 'admin.rotaForm.saved');
  }
  const { scheduleId } = defined.value;
  const path = `/attendance/schedules/${encodeURIComponent(scheduleId)}`;
  const placed = await sendAll(`${path}/placements`, input.placements);
  if (placed.kind !== 'ok') return finish(placed, back, 'admin.rotaForm.saved');
  const published = await apiSend('POST', `${path}/publication`, {
    expectedVersion: await versionOfSchedule(scheduleId),
  });
  if (published.kind !== 'ok') return finish(published, back, 'admin.rotaForm.saved');
  const done = `/attendance?view=setup&lang=${text(form, 'lang') || 'en'}`;
  if (!(await assignAll(scheduleId, many(form, 'people'), input.anchor))) {
    return refuse(done, 'admin.rotaForm.someNotAssigned');
  }
  return finish({ kind: 'ok', value: undefined }, back, 'admin.rotaForm.saved', done);
};

const DATE = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * "Change" on a shift (owner test 20 Dec 2026): the new times from a date. Attendance makes the next
 * version, moves rotas and rota days that used the shift over from that date, and leaves the days
 * before it on the old times.
 */
export const changeShift = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const input = shiftInputOf(form);
  const from = text(form, 'effectiveFrom');
  if (input === undefined || !DATE.test(from)) return refuse(back, 'admin.shiftForm.incomplete');
  const breakStart = text(form, 'breakStart');
  const breakEnd = text(form, 'breakEnd');
  const withBreak = CLOCK.test(breakStart) && CLOCK.test(breakEnd);
  return finish(
    await apiSend('PATCH', `/attendance/shifts/${encodeURIComponent(text(form, 'shiftId'))}`, {
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
      effectiveFrom: from,
      name: input.name,
      kind: input.kind,
      startLocal: input.start,
      endLocal: input.end,
      graceInMinutes: optionalNumber(form, 'graceInMinutes') ?? 0,
      graceOutMinutes: optionalNumber(form, 'graceOutMinutes') ?? 0,
      ...(withBreak ? { breakStartLocal: breakStart, breakEndLocal: breakEnd } : {}),
    }),
    back,
    'admin.shiftForm.changed',
  );
};

/** "Change" on a rota (owner test 20 Dec 2026): its name and each day's shift, from a date. */
export const changeRota = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const days = optionalNumber(form, 'cycleLengthDays') ?? 0;
  const name = bilingual(form, 'name');
  const from = text(form, 'effectiveFrom');
  const placements = days >= 1 && days <= 366 ? placementsOf(form, days) : [];
  if (name.en === '' || name.ar === '' || !DATE.test(from) || placements.length === 0) {
    return refuse(back, 'admin.rotaForm.incomplete');
  }
  return finish(
    await apiSend(
      'PATCH',
      `/attendance/schedules/${encodeURIComponent(text(form, 'scheduleId'))}`,
      {
        expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
        effectiveFrom: from,
        name,
        placements,
      },
    ),
    back,
    'admin.rotaForm.changed',
  );
};
