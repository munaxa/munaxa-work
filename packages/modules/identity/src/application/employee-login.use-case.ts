import {
  isUuidV7,
  success,
  type Command,
  type CommandHandler,
  type EventOrigin,
  type HandlerFailure,
  type Query,
  type QueryHandler,
  type Result,
  type Transaction,
} from '@work/kernel';

import { EmploymentLink } from '../domain/employment-link.js';
import { TenantMembership } from '../domain/tenant-membership.js';
import type { WorkforceUser } from '../domain/workforce-user.js';
import type { IdentityResult } from '../domain/identity-rejection.js';
import { isActingMembership } from '../domain/identity-vocabulary.js';

import { admit, openPortals, resolveUser, seedPreferences } from './accept-invitation.use-case.js';
import { refusingAnotherHolder } from './employment-link-holder.js';
import {
  conflicted,
  isCallersMembership,
  originOfCurrentRequest,
  refusedBy,
} from './identity-context.js';
import { IdentityPermissions } from './identity-permissions.js';
import type { IdentityDependencies } from './identity-dependencies.js';

/**
 * "Add employee login" (Munaxa Work walkthrough C-1), the Work half.
 *
 * The API has already asked Identity to add the sign-in (an invitation: nobody chooses the
 * person's password) in the tenant's own Identity organisation, with `work-employee`, and Identity
 * answered the account. This, in **one transaction**, makes that account a member of this tenant,
 * links it to the employment, opens the employee portal and seeds the tenant's language defaults.
 *
 * **Idempotent.** A retry, or a second click, finds the membership and the link the first one
 * made and changes nothing: an active membership is reused, an ended one is readmitted (a rehire
 * is the same person), and a suspended one is refused rather than quietly restored.
 *
 * **One login per employment.** An employment already linked to an active membership of another
 * account is refused (`conflict`): two people signing in as one employee is the mistake this
 * screen exists to prevent. Concurrent requests are decided by the one-holder index (L-2).
 *
 * **Never the caller's own account** (Work security review 02, S2-2): an administrator cannot give
 * themselves somebody else's job, and with it that job's own payslips and leave. The API refuses an
 * account somebody already uses before this runs; this refuses the caller again, by their own
 * workforce user, whatever the API was told. The new link is primary only when the member holds
 * no other job, and its event carries the administrator as actor.
 */

export interface AddEmployeeLogin extends Command {
  readonly commandName: 'identity.add-employee-login';
  /** The Identity account Identity answered for the address; never taken from the caller. */
  readonly platformUserId: string;
  readonly employmentId: string;
}

export interface EmployeeLoginAdded {
  readonly membershipId: string;
  readonly employmentId: string;
  readonly linkId: string;
  /** False when this request found everything already in place. */
  readonly changed: boolean;
}

export const EMPLOYMENT_HAS_ANOTHER_LOGIN = 'identity.employment_has_another_login';
/** The account Identity answered is the caller's own (S2-2). */
export const EMPLOYEE_LOGIN_IS_CALLER = 'identity.employee_login_is_caller';

export const addEmployeeLoginHandler = (
  dependencies: IdentityDependencies,
): CommandHandler<AddEmployeeLogin, EmployeeLoginAdded> => ({
  commandName: 'identity.add-employee-login',
  permission: IdentityPermissions.employeeLoginManage,

  validate: (command) => [
    ...(command.platformUserId.trim() === ''
      ? [{ field: 'platformUserId', message: 'is required' }]
      : []),
    ...(isUuidV7(command.employmentId)
      ? []
      : [{ field: 'employmentId', message: 'must be an employment identifier' }]),
  ],

  // The one-holder index's refusal rolls the whole transaction back, admission included (L-A).
  handle: async (command) =>
    refusingAnotherHolder(EMPLOYMENT_HAS_ANOTHER_LOGIN, () => addLogin(dependencies, command)),
});

/** The handler's one transaction: resolve, refuse, admit, link, open the portal, seed defaults. */
const addLogin = (
  dependencies: IdentityDependencies,
  command: AddEmployeeLogin,
): Promise<Result<EmployeeLoginAdded, HandlerFailure>> =>
  dependencies.unitOfWork.execute(async (transaction) => {
    const now = dependencies.clock.now();
    const origin = originOfCurrentRequest();
    const user = await resolveUser(dependencies, transaction, command.platformUserId, origin, now);
    if (!user.ok) return refusedBy(user.error);
    const refusal = await refusalFor(dependencies, transaction, user.value, command.employmentId);
    if (refusal !== undefined) return conflicted(refusal);

    const member = await membershipFor(dependencies, transaction, user.value, origin, now);
    if (!member.ok) return refusedBy(member.error);
    const { membership, changed: admitted } = member.value;

    const existing = (
      await dependencies.stores.employmentLinks.forMembership(transaction, membership.id)
    ).find((link) => link.employmentId === command.employmentId && link.status === 'linked');
    const linkId =
      existing?.id ??
      (await link(dependencies, transaction, membership, command.employmentId, {
        origin,
        now,
      }));

    await openPortals(
      dependencies,
      transaction,
      { origin, occurredAt: now },
      { membership, portals: ['employee'] },
    );
    await seedPreferences(dependencies, transaction, membership, origin, now);

    return success({
      membershipId: membership.id,
      employmentId: command.employmentId,
      linkId,
      changed: admitted || existing === undefined,
    });
  });

/** Why this account may not take this job: it is the caller's, or someone else holds the job. */
const refusalFor = async (
  dependencies: IdentityDependencies,
  transaction: Transaction,
  user: WorkforceUser,
  employmentId: string,
): Promise<string | undefined> => {
  if (isCallersMembership({ workforceUserId: user.id })) return EMPLOYEE_LOGIN_IS_CALLER;
  const holders = await dependencies.stores.memberships.activeForEmployment(
    transaction,
    employmentId,
  );
  return holders.some((holder) => holder.workforceUserId !== user.id)
    ? EMPLOYMENT_HAS_ANOTHER_LOGIN
    : undefined;
};

/** The person's membership here: reused when active, admitted or readmitted otherwise. */
const membershipFor = async (
  dependencies: IdentityDependencies,
  transaction: Transaction,
  user: WorkforceUser,
  origin: EventOrigin,
  now: Date,
): Promise<
  IdentityResult<{ readonly membership: TenantMembership; readonly changed: boolean }>
> => {
  const existing = await dependencies.stores.memberships.byUser(transaction, user.id);
  if (existing !== undefined && isActingMembership(existing.status)) {
    return {
      ok: true,
      value: { membership: TenantMembership.rehydrate(existing), changed: false },
    };
  }
  const admitted = await admit(dependencies, transaction, user, origin, now);
  return admitted.ok
    ? { ok: true, value: { membership: admitted.value, changed: true } }
    : admitted;
};

/**
 * Links the employment; primary only when the member holds no other job at all (S2-2). The
 * one-holder index may refuse the insert (L-2); the handler maps that outside the transaction.
 */
const link = async (
  dependencies: IdentityDependencies,
  transaction: Transaction,
  membership: TenantMembership,
  employmentId: string,
  { origin, now }: { readonly origin: EventOrigin; readonly now: Date },
): Promise<string> => {
  const held = (
    await dependencies.stores.employmentLinks.forMembership(transaction, membership.id)
  ).filter((existing) => existing.status === 'linked');
  const created = EmploymentLink.link(
    {
      tenantId: membership.tenantId,
      membershipId: membership.id,
      employmentId,
      isPrimary: held.length === 0,
    },
    origin,
    now,
  );
  await dependencies.stores.employmentLinks.insert(transaction, created.snapshot());
  transaction.collect(created.pullEvents());
  return created.id;
};

export interface MemberPlatformAccounts extends Query {
  readonly queryName: 'identity.member-platform-accounts';
  /** At most 100 membership identifiers of this tenant; others are left out. */
  readonly membershipIds: readonly string[];
}

export interface MemberPlatformAccountEntry {
  readonly membershipId: string;
  readonly platformUserId: string;
  readonly status: string;
}

/**
 * The Identity account behind each of up to 100 memberships of this tenant, so the member list can
 * show each member's sign-in address and name from Identity (C-1). Guarded by
 * `identity.membership.read`: the list it serves is one a reader already sees. Memberships of
 * another tenant are invisible under the tenant's filter and row-level security, so they are
 * simply absent from the answer.
 */
export const memberPlatformAccountsHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<MemberPlatformAccounts, readonly MemberPlatformAccountEntry[]> => ({
  queryName: 'identity.member-platform-accounts',
  permission: IdentityPermissions.membershipRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const entries: MemberPlatformAccountEntry[] = [];
      for (const membershipId of new Set(query.membershipIds.slice(0, 100))) {
        const membership = await dependencies.stores.memberships.byId(transaction, membershipId);
        if (membership === undefined) continue;
        const user = await dependencies.stores.users.byId(transaction, membership.workforceUserId);
        if (user === undefined) continue;
        entries.push({
          membershipId,
          platformUserId: user.platformUserId,
          status: membership.status,
        });
      }
      return success(entries);
    }),
});
