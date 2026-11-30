import { success, type Query, type QueryHandler } from '@work/kernel';

import type { MemberPlatformAccountView } from '../contracts/views.js';
import { isActingMembership } from '../domain/identity-vocabulary.js';

import { notFound } from './identity-context.js';
import { IdentityPermissions } from './identity-permissions.js';
import type { IdentityDependencies } from './identity-dependencies.js';

/**
 * Which Platform account a membership of this tenant belongs to, so the API can ask Identity about
 * that account's Work roles (Work ADR-0081, Identity ADR-0009).
 *
 * **It is how a role change is bound to this tenant.** The administrator names a membership; this
 * finds it under the tenant's own filter and row-level security, so an identifier from another
 * tenant answers `not_found` exactly like one that names nothing, and only then is the account it
 * belongs to handed to Identity. Identity scopes the change to the administrator's organisation a
 * second time, independently.
 *
 * **Guarded by `identity.membership.manage`, not read.** The account identifier is used for one
 * thing, administering a member's roles, and nobody who cannot administer members needs it.
 *
 * **It says whether the membership may act** (review L-4). A role is given only to a member who
 * can use it: an ended or suspended membership resolves no tenant, so a role given to its account
 * would sit unused until somebody restored it. The API refuses to give one; taking one away stays
 * allowed, so an administrator can still tidy up after a member left.
 *
 * **Infrastructure failure raises**, and a membership whose user cannot be found is `not_found`
 * rather than a guess.
 */
export interface MemberPlatformAccount extends Query {
  readonly queryName: 'identity.member-platform-account';
  readonly membershipId: string;
}

export const memberPlatformAccountHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<MemberPlatformAccount, MemberPlatformAccountView> => ({
  queryName: 'identity.member-platform-account',
  permission: IdentityPermissions.membershipManage,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const membership = await dependencies.stores.memberships.byId(
        transaction,
        query.membershipId,
      );
      if (membership === undefined) return notFound('membership');

      const user = await dependencies.stores.users.byId(transaction, membership.workforceUserId);
      if (user === undefined) return notFound('membership');

      return success({
        membershipId: membership.id,
        platformUserId: user.platformUserId,
        active: isActingMembership(membership.status),
      });
    }),
});
