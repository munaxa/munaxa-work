import type { AccountMembership, IdentityDispatcher } from '@work/identity';

import type { AddedLogin, IdentityAccountsClient } from './identity-accounts.client.js';
import type { WorkRoleCall } from './work-roles.client.js';

/** The role every new employee login starts with (kept equal to the service's). */
const EMPLOYEE_ROLE = 'work-employee';

/**
 * Takes back what one "Add employee login" request did at Identity when Work will not finish it
 * (security review 02, S2-2 and S2-6): an account it made is withdrawn (links revoked, roles
 * removed); a role it gave an account that already existed is removed. Never an account another
 * request has meanwhile made a member of this tenant (Addendum 1, A1-6): that one is left alone,
 * and so is one whose membership cannot be checked. Best effort: false when Identity could not be
 * reached or the membership could not be checked, for the caller to record as a failed undo; the
 * refusal stands either way.
 */
export const undoAdd = async (
  dispatcher: IdentityDispatcher,
  identity: IdentityAccountsClient,
  call: WorkRoleCall,
  added: AddedLogin,
): Promise<boolean> => {
  try {
    if (added.created) {
      const member = await dispatcher.ask<
        { readonly membershipId: string } | null,
        AccountMembership
      >({ queryName: 'identity.account-membership', platformUserId: added.accountId });
      // Unchecked is not undone, and not reported as undone either (Addendum 2, L-3): the
      // caller records the failed undo for an operator to look at.
      if (!member.ok) return false;
      if (member.value === null) await identity.withdrawInvitation(call, added.accountId);
    } else if (added.roleChanged === true) {
      await identity.change('DELETE', call, added.accountId, EMPLOYEE_ROLE);
    }
    return true;
  } catch {
    return false;
  }
};
