'use server';

import { apiSend } from '../shell/api-write';
import { backOf, bilingual, many, optionalNumber, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * The company's working week and public holidays (walkthrough M-1, admin side).
 *
 * Leave counts a request in working days against the organization calendar that applies, so a
 * company with no calendar cannot take a single day of leave. These are the Organization API's own
 * calendar operations behind `organization.calendar.manage`; the API validates and decides.
 */

/** The one calendar the setup screen keeps: tenant-wide, named for what it is. */
const COMPANY_WEEK = 'company-week';

const weekdays = (form: FormData): number[] => many(form, 'workingDays').map(Number);

/** Defines the company's working week, tenant-wide, from a date. */
export const defineWorkingWeek = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/organization/calendars', {
    code: COMPANY_WEEK,
    name: { en: 'Working week', ar: 'أسبوع العمل' },
    timeZone: text(form, 'timeZone') || 'Asia/Amman',
    workingDays: weekdays(form),
    effectiveFrom: text(form, 'effectiveFrom'),
  });
  return finish(outcome, backOf(form), 'admin.result.workingWeekSaved');
};

/** Changes which days are worked. */
export const amendWorkingWeek = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('PATCH', `/organization/calendars/${segment(form, 'calendarId')}`, {
    workingDays: weekdays(form),
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return finish(outcome, backOf(form), 'admin.result.workingWeekSaved');
};

/** A public holiday: a date nobody works, named in both languages. */
export const recordHoliday = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/organization/calendars/${segment(form, 'calendarId')}/days`,
    { onDate: text(form, 'onDate'), kind: 'holiday', name: bilingual(form, 'name') },
  );
  return finish(outcome, backOf(form), 'admin.result.holidayRecorded');
};

/** Takes a recorded holiday off the calendar. */
export const removeHoliday = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'DELETE',
    `/organization/calendars/${segment(form, 'calendarId')}/days/${segment(form, 'onDate')}`,
  );
  return finish(outcome, backOf(form), 'admin.result.holidayRemoved');
};

const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/**
 * The company weekend, chosen as the days nobody works (owner ask, 7 Dec 2026: "let the HR manager
 * identify the weekends to exclude them from leave, like Friday and Saturday in Jordan, and some
 * companies only Friday"). Stored as the working week it implies, on the same company calendar.
 */
export const saveWeekend = async (form: FormData): Promise<void> => {
  const weekend = new Set(many(form, 'weekendDays').map(Number));
  const workingDays = ALL_WEEKDAYS.filter((day) => !weekend.has(day));
  const calendarId = text(form, 'calendarId');
  const outcome =
    calendarId === ''
      ? await apiSend('POST', '/organization/calendars', {
          code: COMPANY_WEEK,
          name: { en: 'Working week', ar: 'أسبوع العمل' },
          timeZone: text(form, 'timeZone') || 'Asia/Amman',
          workingDays,
          effectiveFrom: text(form, 'effectiveFrom'),
        })
      : await apiSend('PATCH', `/organization/calendars/${segment(form, 'calendarId')}`, {
          workingDays,
          expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
        });
  return finish(outcome, backOf(form), 'admin.result.weekendSaved');
};
