'use server';

import { apiSend } from '../shell/api-write';
import { backOf, segment } from '../shell/form-data';
import { finish } from '../shell/form-result';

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
