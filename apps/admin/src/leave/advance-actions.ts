'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * HR opening part of next year's leave for one person, and closing it again (owner ask, 7 Dec
 * 2026). The API decides who may (`leave.adjust`) and checks every value; days are sent as minutes
 * of an eight-hour day, the length the balances on this screen are shown in.
 */

const DAY_MINUTES = 480;

export const openAdvanceLeave = async (form: FormData): Promise<void> => {
  const days = optionalNumber(form, 'days') ?? 0;
  const outcome = await apiSend('PUT', '/leave/advances', {
    employmentId: text(form, 'employmentId'),
    leaveTypeId: text(form, 'leaveTypeId'),
    allowedMinutes: Math.round(days * DAY_MINUTES),
    note: text(form, 'note'),
  });
  return finish(outcome, backOf(form), 'admin.result.advanceOpened');
};

export const closeAdvanceLeave = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/leave/advances/closing', {
    employmentId: text(form, 'employmentId'),
    leaveTypeId: text(form, 'leaveTypeId'),
  });
  return finish(outcome, backOf(form), 'admin.result.advanceClosed');
};
