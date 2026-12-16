'use server';

import { apiSend } from '../shell/api-write';
import { backOf, bilingual, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * An outside person's name and "Remove from company" (owner, 16 Dec 2026).
 *
 * The name is Work's business profile of the membership, in both languages (the API refuses one
 * without the other); it is what every list shows, and it makes no employee record. Removing asks
 * Work's API to take away every Munaxa Work role in Identity and then end the membership; it decides
 * who may, and this only sends the reason the administrator typed in the pop-up.
 */

export const saveMemberName = async (form: FormData): Promise<void> => {
  const displayName = bilingual(form, 'displayName');
  return finish(
    await apiSend('PUT', `/identity/members/${segment(form, 'membershipId')}/profile`, {
      displayName: { en: displayName.en.trim(), ar: displayName.ar.trim() },
    }),
    backOf(form),
    'admin.result.nameSaved',
  );
};

export const removeMember = async (form: FormData): Promise<void> => {
  const lang = text(form, 'lang') === 'ar' ? 'ar' : 'en';
  return finish(
    await apiSend('POST', `/identity/members/${segment(form, 'membershipId')}/removal`, {
      reason: text(form, 'reason').trim(),
    }),
    backOf(form),
    'admin.result.memberRemoved',
    `/access?who=outside&lang=${lang}`,
  );
};
