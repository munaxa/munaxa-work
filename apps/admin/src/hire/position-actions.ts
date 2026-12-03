'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, bilingual, optionalText, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

import { positionCodeFrom } from './position-code';
import { hireStep, KEPT_JOB_FIELDS, keptValue } from './steps-address';

/**
 * "New position" inside step 2 of New employee (owner request, 3 Dec 2026): add the position the
 * company does not have yet, then come back to the job with it chosen and everything else the form
 * held kept. The same `POST /organization/positions` the Organisation screen sends, so the API's
 * permission (`organization.position.manage`) and its code rules apply unchanged.
 */

const suffix = (): string => Math.random().toString(36).slice(2, 6).toUpperCase();

const define = (
  code: string,
  title: { readonly en: string; readonly ar: string },
): Promise<WriteOutcome<{ readonly positionId?: string }>> =>
  apiSend<{ readonly positionId?: string }>('POST', '/organization/positions', {
    code,
    title,
    effectiveFrom: new Date().toISOString().slice(0, 10),
  });

/**
 * A code made from the title may already be taken by another position: try once more with a short
 * suffix. A code the person typed is theirs to change.
 */
const defineOnce = async (
  chosenCode: string | undefined,
  title: { readonly en: string; readonly ar: string },
): Promise<WriteOutcome<{ readonly positionId?: string }>> => {
  const code = chosenCode ?? positionCodeFrom(title.en);
  const defined = await define(code, title);
  if (defined.kind === 'ok' || defined.status !== 409 || chosenCode !== undefined) return defined;
  return define(`${code}-${suffix()}`, title);
};

const kept = (form: FormData): Record<string, string> => {
  const values: Record<string, string> = {};
  for (const name of KEPT_JOB_FIELDS) {
    const value = keptValue(optionalText(form, name));
    if (value !== undefined) values[name] = value;
  }
  return { ...values, kept: '1' };
};

export const hireNewPosition = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const title = bilingual(form, 'newPositionTitle');
  if (title.en === '' || title.ar === '') return refuse(back, 'admin.hire.positionTitleMissing');
  const defined = await defineOnce(optionalText(form, 'newPositionCode'), title);
  const positionId = defined.kind === 'ok' ? defined.value?.positionId : undefined;
  if (positionId === undefined) return finish(defined, back, 'admin.hire.positionAdded');
  const next = hireStep(
    text(form, 'lang') === 'ar' ? 'ar' : 'en',
    'job',
    { personId: text(form, 'personId') },
    { ...kept(form), positionId },
  );
  return finish(defined, back, 'admin.hire.positionAdded', next);
};
