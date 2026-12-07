import { success, type Query, type QueryHandler } from '@work/kernel';

import { currentTenant } from './identity-context.js';
import { IdentityPermissions } from './identity-permissions.js';
import type { IdentityDependencies } from './identity-dependencies.js';

/**
 * The job behind each of up to 100 people named by their workforce user (owner ask 6 Dec 2026:
 * leave showed who asked and who decided as long identifiers).
 *
 * Other modules record who acted as `user:<workforce user>`. A screen asks this once per page to
 * name those people: each answer is the person's membership of the tenant in context and its main
 * job, which the screen then names from Employment like any other job. Somebody with no membership
 * here is simply left out, so nothing outside this tenant is said about anybody.
 *
 * A member with no job (an administrator, an HR officer without an employee record) is named by
 * their business profile's display name instead (owner ask 7 Dec 2026: "approved by" still showed
 * an identifier when the administrator approved).
 */
export interface JobsForUsers extends Query {
  readonly queryName: 'identity.jobs-for-users';
  readonly workforceUserIds: readonly string[];
}

export interface UserJob {
  readonly workforceUserId: string;
  readonly membershipId: string;
  readonly employmentId?: string;
  /** The member's display name by language, only for a member with no job here. */
  readonly displayName?: Readonly<Record<string, string>>;
}

export const MAX_USERS_PER_ASK = 100;

export const jobsForUsersHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<JobsForUsers, readonly UserJob[]> => ({
  queryName: 'identity.jobs-for-users',
  permission: IdentityPermissions.employmentLinkRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found: UserJob[] = [];
      for (const workforceUserId of [...new Set(query.workforceUserIds)].slice(
        0,
        MAX_USERS_PER_ASK,
      )) {
        const membership = await dependencies.stores.memberships.byUser(
          transaction,
          workforceUserId,
        );
        // The store reads the tenant in context; checked again here so no other company's member
        // can ever be named, whatever store is behind it.
        if (membership === undefined || membership.tenantId !== currentTenant()) continue;
        const link = await dependencies.stores.employmentLinks.primaryFor(
          transaction,
          membership.id,
        );
        const profile =
          link === undefined
            ? await dependencies.stores.profiles.forMembership(transaction, membership.id)
            : undefined;
        found.push({
          workforceUserId,
          membershipId: membership.id,
          ...(link === undefined ? {} : { employmentId: link.employmentId }),
          ...(profile === undefined ? {} : { displayName: profile.displayName }),
        });
      }
      return success(found);
    }),
});
