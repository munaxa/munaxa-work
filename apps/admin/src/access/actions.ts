'use server';

import { apiSend } from '../shell/api-write';
import { backOf, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

import { colleagueResultKey } from './sign-ins';

/**
 * Giving and taking a Munaxa Work role (munaxa-work#67 contract).
 *
 * Both are idempotent at the API: giving a role already held, or taking one not held, changes
 * nothing and says so. Identity decides everything that matters (self-assignment, segregation of
 * duties, the last administrator, a recent sign-in for privileged roles); this sends the request and
 * shows the refusal in words.
 */

const rolePath = (form: FormData): string =>
  `/identity/members/${segment(form, 'membershipId')}/work-roles/${segment(form, 'roleKey')}`;

export const giveRole = async (form: FormData): Promise<void> =>
  finish(await apiSend('PUT', rolePath(form)), backOf(form), 'admin.result.roleGiven');

export const takeRole = async (form: FormData): Promise<void> =>
  finish(await apiSend('DELETE', rolePath(form)), backOf(form), 'admin.result.roleTaken');

interface ColleagueInvited {
  readonly membershipId?: string;
  readonly login?: string;
}

/**
 * "Invite a colleague" (new-customer walkthrough E2): the administrator names an address, a name
 * and one Work role; Identity makes the sign-in and emails the person, Work admits them. On
 * success the administrator lands on that member's roles, where more can be given.
 */
export const inviteColleague = async (form: FormData): Promise<void> => {
  const lang = text(form, 'lang') === 'ar' ? 'ar' : 'en';
  const outcome = await apiSend<ColleagueInvited>('POST', '/identity/colleagues', {
    email: text(form, 'email'),
    displayName: text(form, 'displayName'),
    role: text(form, 'role'),
    locale: text(form, 'locale') === 'ar' ? 'ar' : 'en',
  });
  const added = outcome.kind === 'ok' ? outcome.value : undefined;
  const next =
    added?.membershipId === undefined
      ? undefined
      : `/access/${encodeURIComponent(added.membershipId)}?lang=${lang}`;
  return finish(outcome, backOf(form), colleagueResultKey(added?.login), next);
};

/**
 * Link a member to their job and open the employee portal (and, when asked, the team portal):
 * walkthrough E2, for a colleague who was invited before HR added their job. A portal already
 * open is not an error.
 */
export const linkJob = async (form: FormData): Promise<void> => {
  const membershipId = segment(form, 'membershipId');
  const linked = await apiSend('POST', `/identity/members/${membershipId}/employments`, {
    employmentId: text(form, 'employmentId'),
    isPrimary: true,
  });
  if (linked.kind !== 'ok') return finish(linked, backOf(form), 'admin.result.jobLinked');
  const portals = text(form, 'managerPortal') === 'on' ? ['employee', 'manager'] : ['employee'];
  for (const portal of portals) {
    await apiSend('POST', `/identity/members/${membershipId}/portals`, { portal });
  }
  return finish(linked, backOf(form), 'admin.result.jobLinked');
};
