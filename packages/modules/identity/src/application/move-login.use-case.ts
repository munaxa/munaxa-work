import { isUuidV7, success, type Command, type CommandHandler } from '@work/kernel';

import { EmploymentLink } from '../domain/employment-link.js';

import { EMPLOYMENT_HAS_ANOTHER_LOGIN } from './employee-login.use-case.js';
import { refusingAnotherHolder } from './employment-link-holder.js';
import { EMPLOYMENT_LINK_IS_CALLER, demoteIncumbent } from './employment-linking.use-case.js';
import {
  conflicted,
  currentTenant,
  isCallersMembership,
  notFound,
  originOfCurrentRequest,
  refusedBy,
} from './identity-context.js';
import { IdentityPermissions } from './identity-permissions.js';
import type { IdentityDependencies } from './identity-dependencies.js';

/**
 * Rehire (owner pick 10 Dec 2026): somebody who left comes back on a new job, and the login they
 * had moves with them. In one transaction the old job's link is detached and the new job becomes
 * the member's main job, so there is never a moment with both or neither.
 *
 * The same guards as linking a job (security review 02 Addendum 1, P-1): never the caller's own
 * login, never onto a job another member already holds (the one-holder index decides a race), and
 * not a login whose membership has ended (it is added afresh instead). Whether the two jobs belong
 * to one person, and that the old one ended, is the Employment module's to say: the API checks it
 * before sending this.
 */

/** The login to move has ended its membership here: a new login is added instead. */
export const MEMBERSHIP_ENDED = 'identity.membership_ended';

export interface MoveLoginToJob extends Command {
  readonly commandName: 'identity.move-login-to-job';
  readonly fromEmploymentId: string;
  readonly toEmploymentId: string;
}

export interface LoginMoved {
  readonly membershipId: string;
  readonly linkId: string;
  /** `active`, or `suspended`: then the admin reinstates the sign-in on Roles and access. */
  readonly membershipStatus: string;
}

export const moveLoginToJobHandler = (
  dependencies: IdentityDependencies,
): CommandHandler<MoveLoginToJob, LoginMoved> => ({
  commandName: 'identity.move-login-to-job',
  permission: IdentityPermissions.employmentLinkManage,

  validate: (command) => [
    ...(isUuidV7(command.fromEmploymentId)
      ? []
      : [{ field: 'fromEmploymentId', message: 'must be an employment identifier' }]),
    ...(isUuidV7(command.toEmploymentId) && command.toEmploymentId !== command.fromEmploymentId
      ? []
      : [{ field: 'toEmploymentId', message: 'must be another employment identifier' }]),
  ],

  handle: async (command) =>
    refusingAnotherHolder(EMPLOYMENT_HAS_ANOTHER_LOGIN, () =>
      dependencies.unitOfWork.execute(async (transaction) => {
        const { memberships, employmentLinks } = dependencies.stores;
        const holder = await memberships.holderOfEmployment(transaction, command.fromEmploymentId);

        if (holder === undefined) return notFound('employment login');
        if (isCallersMembership(holder)) return conflicted(EMPLOYMENT_LINK_IS_CALLER);
        if (holder.status === 'ended') return conflicted(MEMBERSHIP_ENDED);

        const others = await memberships.activeForEmployment(transaction, command.toEmploymentId);
        if (others.some((other) => other.id !== holder.id)) {
          return conflicted(EMPLOYMENT_HAS_ANOTHER_LOGIN);
        }

        const links = await employmentLinks.forMembership(transaction, holder.id);
        const old = links.find(
          (link) => link.employmentId === command.fromEmploymentId && link.status === 'linked',
        );
        if (old === undefined) return notFound('employment link');

        const origin = originOfCurrentRequest();
        const now = dependencies.clock.now();

        const detached = EmploymentLink.rehydrate(old);
        const unlinked = detached.unlink('Rehired on a new job', origin, now);
        if (!unlinked.ok) return refusedBy(unlinked.error);
        await employmentLinks.update(transaction, detached.snapshot(), old.version);
        transaction.collect(detached.pullEvents());

        // Another job this member still holds (concurrent employment) steps down from main.
        await demoteIncumbent(dependencies, transaction, holder.id, origin, now);

        const link = EmploymentLink.link(
          {
            tenantId: currentTenant(),
            membershipId: holder.id,
            employmentId: command.toEmploymentId,
            isPrimary: true,
          },
          origin,
          now,
        );
        await employmentLinks.insert(transaction, link.snapshot());
        transaction.collect(link.pullEvents());

        return success({
          membershipId: holder.id,
          linkId: link.id,
          membershipStatus: holder.status,
        });
      }),
    ),
});
