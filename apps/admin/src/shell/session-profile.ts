import { cache } from 'react';

import { apiOutcome, type ApiState } from './api-request';
import type { Language } from './locale';

/**
 * Who is signed in, as the Work API answers `GET /session/me`: their name, their company, their
 * language and the Work permissions in force for them.
 *
 * Read once per request (`cache`), because the header, the menu and the page all ask, and three
 * reads of the same answer would be three chances to disagree.
 *
 * **The grants hide; they never allow.** The menu leaves out what the person cannot open and a page
 * leaves out a form the API would refuse, because a control that can only fail is a control that
 * lies. The API still checks every request, and a person who types an address the menu hid gets the
 * same refusal they would have got anyway.
 */

export interface BilingualName {
  readonly en?: string;
  readonly ar?: string;
}

export interface SessionProfile {
  readonly tenantId: string;
  readonly membershipId: string;
  readonly grants: readonly string[];
  readonly displayName?: BilingualName;
  readonly organizationName?: BilingualName;
  readonly preferredLanguage?: string;
  readonly tenantLanguage?: string;
  /** Whether the account belongs to more than one organisation; absent when Identity did not say. */
  readonly severalOrganisations?: boolean;
}

export type SessionAnswer =
  | { readonly kind: 'ok'; readonly profile: SessionProfile }
  | { readonly kind: Exclude<ApiState, 'ok'> };

export const loadSessionProfile = cache(async (): Promise<SessionAnswer> => {
  const answer = await apiOutcome<SessionProfile>('/session/me');
  if (answer.kind !== 'ok') return { kind: answer.kind };
  const grants = Array.isArray(answer.value.grants)
    ? answer.value.grants.filter((grant): grant is string => typeof grant === 'string')
    : [];
  return { kind: 'ok', profile: { ...answer.value, grants } };
});

/** Whether the person holds a permission. A courtesy for what to show, never the check. */
export const holds = (profile: SessionProfile | undefined, permission: string): boolean =>
  profile?.grants.includes(permission) === true;

/** The grants of the signed-in person, or none. */
export const currentProfile = async (): Promise<SessionProfile | undefined> => {
  const answer = await loadSessionProfile();
  return answer.kind === 'ok' ? answer.profile : undefined;
};

/** A name in the reader's language, falling back to the other one rather than to nothing. */
export const nameIn = (name: BilingualName | undefined, language: Language): string | undefined => {
  if (name === undefined) return undefined;
  const preferred = language === 'ar' ? name.ar : name.en;
  const other = language === 'ar' ? name.en : name.ar;
  const chosen = preferred?.trim() !== '' && preferred !== undefined ? preferred : other;
  return chosen === undefined || chosen.trim() === '' ? undefined : chosen;
};

/** A BCP 47 tag reduced to one of the portal's two languages, or nothing for any other. */
export const portalLanguageOf = (tag: string | undefined): Language | undefined => {
  if (tag === undefined) return undefined;
  const primary = tag.toLowerCase().split('-')[0];
  return primary === 'ar' ? 'ar' : primary === 'en' ? 'en' : undefined;
};
