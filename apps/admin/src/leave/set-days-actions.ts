'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';
import { DAY_MINUTES, daysLeftIn } from './set-days-read';

/**
 * Setting a person's leave days (owner, 7 Dec 2026): HR enters how many days the person should
 * have left in a leave year, and that is what they then have. The difference from what they have
 * now is written as one signed adjustment, so the ledger still says who moved the balance, by how
 * much and why. Giving days used to add to what was there (17, then 14, made 31).
 */

export const setLeaveDays = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const employmentId = text(form, 'employmentId');
  const leaveTypeId = text(form, 'leaveTypeId');
  const onDate = text(form, 'onDate');
  const days = optionalNumber(form, 'days');

  if (days === undefined || days < 0 || days > 366) return refuse(back, 'admin.setDays.badDays');

  const now = await daysLeftIn(employmentId, leaveTypeId, onDate);
  if (now === undefined) return refuse(back, 'admin.setDays.unreadable');

  const change = Math.round(days * DAY_MINUTES) - now;
  if (change === 0) return refuse(back, 'admin.setDays.unchanged');

  const outcome = await apiSend('POST', '/leave/adjustments', {
    employmentId,
    leaveTypeId,
    effectiveOn: onDate,
    minutes: change,
    reasonCode: 'set-by-hr',
    note: `Leave days set to ${String(days)} by HR.`,
  });
  return finish(outcome, back, 'admin.result.leaveDaysSet');
};
