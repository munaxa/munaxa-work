'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, many, segment, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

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

/** Up to this many people at once from the Roles panel's picker (owner, 20 Dec 2026). */
const MAX_AT_ONCE = 50;

/**
 * Gives a role to each person ticked, one after another. The first refusal stops and is what the
 * person is shown; those given before it keep the role.
 */
export const giveRole = async (form: FormData): Promise<void> => {
  const people = many(form, 'membershipId').slice(0, MAX_AT_ONCE);
  if (people.length === 0) return refuse(backOf(form), 'admin.users.pickSomeone');
  let outcome: WriteOutcome = { kind: 'ok', value: undefined };
  for (const membershipId of people) {
    outcome = await apiSend(
      'PUT',
      `/identity/members/${encodeURIComponent(membershipId)}/work-roles/${segment(form, 'roleKey')}`,
    );
    if (outcome.kind !== 'ok') break;
  }
  return finish(outcome, backOf(form), 'admin.result.roleGiven');
};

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
