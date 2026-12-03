'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, optionalText, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

import { addPerson } from './person-writes';

/**
 * What the People screens can change, as the signed-in person (C-2).
 *
 * Each action is one form: it shapes the body the API names, sends it with the person's own
 * credential, and returns to the page with what happened. The API checks the permission
 * (`people.person.manage`, `people.identifier.manage`, `people.contact.manage`), validates the body,
 * runs duplicate detection and refuses what it must; nothing here decides any of that.
 */

export const createPerson = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const { outcome } = await addPerson(form);
  return finish(outcome, back, 'admin.result.personCreated', optionalText(form, 'next'));
};

export const changePersonStatus = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('PATCH', `/people/${segment(form, 'personId')}/status`, {
    status: text(form, 'status'),
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return finish(outcome, backOf(form), 'admin.result.personStatusChanged');
};
