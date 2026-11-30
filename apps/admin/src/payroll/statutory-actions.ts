'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

import { profilePath } from './statutory';
import { profileFromForm } from './statutory-form-data';

/**
 * Saving a Jordan statutory profile (munaxa-work#74). Every save is a new version: the next payroll
 * run uses it, and a run already calculated keeps the version it used. The version read is sent
 * back, so a save made over somebody else's is refused rather than silently replacing it.
 */
export const saveStatutoryProfile = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const read = profileFromForm(form);
  if (!read.ok) return refuse(back, `admin.statutory.invalid.${read.field}`);
  const expectedVersion = optionalNumber(form, 'expectedVersion');
  return finish(
    await apiSend('PUT', profilePath(text(form, 'employmentId')), {
      profile: read.profile,
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
    }),
    back,
    'admin.result.statutorySaved',
  );
};
