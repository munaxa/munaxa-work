import {
  directionOf,
  pagedResult,
  success,
  type PagedResult,
  type Query,
  type QueryHandler,
} from '@work/kernel';

import type { BusinessProfileState } from '../domain/business-profile.js';
import type { DelegationState } from '../domain/delegation.js';
import type { EmploymentLinkState } from '../domain/employment-link.js';
import type { InvitationState } from '../domain/invitation.js';
import type { PortalAssignmentState } from '../domain/portal-assignment.js';
import type { TenantMembershipState } from '../domain/tenant-membership.js';
import type { UserPreferenceState } from '../domain/user-preference.js';
import type {
  BusinessProfileView,
  DelegationView,
  EmploymentLinkView,
  InvitationView,
  PortalAssignmentView,
  TenantMembershipView,
  UserPreferenceView,
} from '../contracts/views.js';

import { currentTenant, notFound } from './identity-context.js';
import { IdentityPermissions } from './identity-permissions.js';
import type { IdentityDependencies } from './identity-dependencies.js';

/**
 * The read side.
 *
 * Queries return contract views, never aggregates: a caller holding an aggregate holds something
 * whose internals are free to change, and the boundary would last until the first refactor.
 *
 * They read the transactional tables directly, which is correct for this phase and stated as a
 * limitation rather than left implicit — these are small, tenant-scoped, index-covered reads,
 * and there is no projection store yet (Phase 1.1's debt register, carried forward). Reporting
 * and dashboards will read projections when there are projections to read.
 */

const MAXIMUM_PAGE_SIZE = 100;
/**
 * State to view, once each.
 *
 * The mapping is spelled out rather than achieved by spreading the state, so that adding a
 * column to a table does not silently publish it through a contract other modules depend on.
 */
const asMembershipView = (state: TenantMembershipState): TenantMembershipView => ({
  id: state.id,
  tenantId: state.tenantId,
  workforceUserId: state.workforceUserId,
  status: state.status,
  ...(state.invitedAt === undefined ? {} : { invitedAt: state.invitedAt }),
  ...(state.joinedAt === undefined ? {} : { joinedAt: state.joinedAt }),
  ...(state.endedAt === undefined ? {} : { endedAt: state.endedAt }),
});

const asInvitationView = (state: InvitationState): InvitationView => ({
  id: state.id,
  email: state.email,
  portals: state.portals,
  status: state.status,
  issuedAt: state.issuedAt,
  expiresAt: state.expiresAt,
  ...(state.acceptedAt === undefined ? {} : { acceptedAt: state.acceptedAt }),
});

const asProfileView = (state: BusinessProfileState): BusinessProfileView => ({
  id: state.id,
  membershipId: state.membershipId,
  displayName: state.displayName,
  ...(state.jobTitle === undefined ? {} : { jobTitle: state.jobTitle }),
  ...(state.businessEmail === undefined ? {} : { businessEmail: state.businessEmail }),
  ...(state.businessPhone === undefined ? {} : { businessPhone: state.businessPhone }),
});

/** Direction is derived here so no client ever has to know which languages read right to left. */
const asPreferenceView = (state: UserPreferenceState): UserPreferenceView => ({
  id: state.id,
  membershipId: state.membershipId,
  language: state.language,
  calendar: state.calendar,
  timeZone: state.timeZone,
  numerals: state.numerals,
  direction: directionOf(state.language),
});

const asPortalView = (state: PortalAssignmentState): PortalAssignmentView => ({
  id: state.id,
  membershipId: state.membershipId,
  portal: state.portal,
  status: state.status,
  grantedAt: state.grantedAt,
  ...(state.revokedAt === undefined ? {} : { revokedAt: state.revokedAt }),
});

const asEmploymentView = (state: EmploymentLinkState): EmploymentLinkView => ({
  id: state.id,
  membershipId: state.membershipId,
  employmentId: state.employmentId,
  isPrimary: state.isPrimary,
  status: state.status,
  linkedAt: state.linkedAt,
  ...(state.unlinkedAt === undefined ? {} : { unlinkedAt: state.unlinkedAt }),
});

const asDelegationView = (state: DelegationState): DelegationView => ({
  id: state.id,
  delegatorMembershipId: state.delegatorMembershipId,
  delegateMembershipId: state.delegateMembershipId,
  scope: state.scope,
  effectiveFrom: state.effectiveFrom,
  effectiveTo: state.effectiveTo,
  status: state.status,
  reason: state.reason,
});

const clampPageSize = (requested: number): number =>
  Math.min(Math.max(requested, 1), MAXIMUM_PAGE_SIZE);

export interface ListMemberships extends Query {
  readonly queryName: 'identity.list-memberships';
  readonly status?: string;
  readonly page: number;
  readonly pageSize: number;
}

export const listMembershipsHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<ListMemberships, PagedResult<TenantMembershipView>> => ({
  queryName: 'identity.list-memberships',
  permission: IdentityPermissions.membershipRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const pageSize = clampPageSize(query.pageSize);
      const page = Math.max(query.page, 1);
      const found = await dependencies.stores.memberships.list(transaction, {
        ...(query.status === undefined ? {} : { status: query.status }),
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });

      return success(
        pagedResult<TenantMembershipView>(
          found.items.map(asMembershipView),
          page,
          pageSize,
          found.total,
        ),
      );
    }),
});

export interface ListInvitations extends Query {
  readonly queryName: 'identity.list-invitations';
  readonly status?: string;
  readonly page: number;
  readonly pageSize: number;
}

export const listInvitationsHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<ListInvitations, PagedResult<InvitationView>> => ({
  queryName: 'identity.list-invitations',
  permission: IdentityPermissions.invitationRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const pageSize = clampPageSize(query.pageSize);
      const page = Math.max(query.page, 1);
      const found = await dependencies.stores.invitations.list(transaction, {
        ...(query.status === undefined ? {} : { status: query.status }),
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });

      return success(
        pagedResult<InvitationView>(found.items.map(asInvitationView), page, pageSize, found.total),
      );
    }),
});

/** Everything a portal needs to render one member's page, in one round trip. */
export interface DescribeMember extends Query {
  readonly queryName: 'identity.describe-member';
  readonly membershipId: string;
}

export interface MemberDescription {
  readonly membership: TenantMembershipView;
  readonly profile?: BusinessProfileView;
  readonly preferences?: UserPreferenceView;
  readonly portals: readonly PortalAssignmentView[];
  readonly employments: readonly EmploymentLinkView[];
  readonly delegations: readonly DelegationView[];
}

export const describeMemberHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<DescribeMember, MemberDescription> => ({
  queryName: 'identity.describe-member',
  permission: IdentityPermissions.membershipRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const membership = await dependencies.stores.memberships.byId(
        transaction,
        query.membershipId,
      );

      if (membership === undefined) return notFound('membership');

      // One round trip's worth of reads, issued together: a member page that made six sequential
      // queries would spend most of its budget waiting rather than working.
      const [profile, preferences, portals, employments, delegations] = await Promise.all([
        dependencies.stores.profiles.forMembership(transaction, query.membershipId),
        dependencies.stores.preferences.forMembership(transaction, query.membershipId),
        dependencies.stores.portals.forMembership(transaction, query.membershipId),
        dependencies.stores.employmentLinks.forMembership(transaction, query.membershipId),
        dependencies.stores.delegations.forDelegator(transaction, query.membershipId),
      ]);

      return success({
        membership: asMembershipView(membership),
        ...(profile === undefined ? {} : { profile: asProfileView(profile) }),
        ...(preferences === undefined ? {} : { preferences: asPreferenceView(preferences) }),
        portals: portals.map(asPortalView),
        employments: employments.map(asEmploymentView),
        delegations: delegations.map(asDelegationView),
      });
    }),
});

/** Name search across every language a profile carries, for the member directory. */
export interface SearchMembers extends Query {
  readonly queryName: 'identity.search-members';
  readonly term: string;
  readonly limit: number;
}

export const searchMembersHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<SearchMembers, readonly BusinessProfileView[]> => ({
  queryName: 'identity.search-members',
  permission: IdentityPermissions.profileRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.profiles.search(
        transaction,
        query.term.trim(),
        clampPageSize(query.limit),
      );

      return success(found.map(asProfileView));
    }),
});

/** Who is currently acting for whom — the question Workflow will ask from Phase 16. */
export interface ActiveDelegationsFor extends Query {
  readonly queryName: 'identity.active-delegations-for';
  readonly delegateMembershipId: string;
  readonly atInstant: Date;
}

export const activeDelegationsForHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<ActiveDelegationsFor, readonly DelegationView[]> => ({
  queryName: 'identity.active-delegations-for',
  permission: IdentityPermissions.delegationRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.delegations.forDelegate(
        transaction,
        query.delegateMembershipId,
        query.atInstant,
      );

      return success(found.map(asDelegationView));
    }),
});

/**
 * Who holds one employment — the reverse of "which jobs does this member hold", and the whole of
 * the capability Phase 16C authorized on this module (D-16C-04).
 *
 * **It answers one question about one job.** Given an employment identifier a caller already holds,
 * which memberships of this tenant are linked to it and may act. There is no filter, no page, no
 * search term, no ordering parameter and no tenant argument — so it cannot be asked "who works
 * here", "who holds role X" or "who is in this department". That narrowness is the authorization:
 * D-16C-04 permitted this one reverse lookup precisely because it is not a directory, and a
 * parameter that widened it would be a capability nobody approved.
 *
 * **Why Identity owns it.** `employment_link` is this module's table and the membership behind an
 * employment is this module's fact. The consumer — Workflow, from Checkpoint 7 — holds an
 * employment identifier it obtained from Employment and needs the person who may sign for it; the
 * alternative was Workflow reading `employment_link` directly, which is the coupling a modular
 * monolith exists to prevent.
 *
 * **What it deliberately does not do.** It does not resolve a reporting line, because Identity has
 * none: `employment_reporting_line` is Employment's table and Employment already publishes the
 * manager in force on a date through `employment.read-employment`. It does not walk a chain, does
 * not take a depth, and does not know what a manager is. A caller composes those two published
 * answers; this one supplies the last link and nothing more.
 *
 * **A list, and never a chosen one.** `employment_link` is unique per `(membership, employment)`
 * pair, so nothing prevents two memberships holding one job. Identity returns everybody it finds
 * in a stable order and leaves the choosing to a caller with approval to choose — collapsing two
 * candidates to the first here would be a routing rule invented in a read.
 *
 * **Empty is a real answer**, and it is not the same answer as a caller getting no employment at
 * all. A job whose holder's membership was suspended or ended returns nothing here while the
 * employment plainly exists, which is exactly what lets a consumer tell "there is nobody to ask"
 * from "there is no such job".
 *
 * Guarded by `identity.employment-link.read`, which already existed and already means this: who is
 * linked to what. No permission was added for this query, and none was widened.
 */
export interface ActiveMembershipsForEmployment extends Query {
  readonly queryName: 'identity.active-memberships-for-employment';
  readonly employmentId: string;
}

export const activeMembershipsForEmploymentHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<ActiveMembershipsForEmployment, readonly TenantMembershipView[]> => ({
  queryName: 'identity.active-memberships-for-employment',
  permission: IdentityPermissions.employmentLinkRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.memberships.activeForEmployment(
        transaction,
        query.employmentId,
      );

      return success(found.map(asMembershipView));
    }),
});

/**
 * The one employment a member holds as their primary, and only if it is still live.
 *
 * The companion to the query above and the other half of what Phase 16C authorized (B-2, approved
 * 2026-08-17). That one goes employment → holder; this one goes member → job. Between them a
 * consumer that holds a membership can reach the employment it belongs to and back again, and
 * nothing else about anybody.
 *
 * **It answers about one member and returns at most one link.** No list, no page, no filter, no
 * search term and no tenant argument. `primaryFor` is the read behind it and it was already here —
 * the application service has used it since Identity's own phase to demote an incumbent primary
 * before promoting another. Publishing it adds a contract, not a capability.
 *
 * **Primary *and* linked, which is one predicate more than the name suggests.** `is_primary` alone
 * would return the job somebody left, because a link keeps its flag until another is promoted. The
 * pairing is exactly P-2's *"primary **active** employment"*, and it is the repository's predicate
 * rather than a second definition written here.
 *
 * **Why this exists rather than a consumer reading `identity.describe-member`.** That query answers
 * the whole of a member's page — profile, preferences, portals, links and delegations — and is
 * guarded by `identity.membership.read`, the permission behind the member register. A consumer that
 * needed one employment identifier would have had to hold the register to get it. This one is
 * guarded by `identity.employment-link.read`, which is the permission for exactly this fact and the
 * one its companion already uses.
 *
 * **Absent is a real answer.** A member with no employment at all, and a member whose links are all
 * unlinked, both return nothing — and that is the fact a caller needs, not an error. Whether the
 * membership itself exists is a different question, and this query does not conflate them.
 */
export interface PrimaryEmploymentForMembership extends Query {
  readonly queryName: 'identity.primary-employment-for-membership';
  readonly membershipId: string;
}

export const primaryEmploymentForMembershipHandler = (
  dependencies: IdentityDependencies,
): QueryHandler<PrimaryEmploymentForMembership, EmploymentLinkView | undefined> => ({
  queryName: 'identity.primary-employment-for-membership',
  permission: IdentityPermissions.employmentLinkRead,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.employmentLinks.primaryFor(
        transaction,
        query.membershipId,
      );

      return success(found === undefined ? undefined : asEmploymentView(found));
    }),
});

/**
 * The job behind each of up to 100 people named by their workforce user (owner ask 6 Dec 2026:
 * leave showed who asked and who decided as long identifiers).
 *
 * Other modules record who acted as `user:<workforce user>`. A screen asks this once per page to
 * name those people: each answer is the person's membership of the tenant in context and its main
 * job, which the screen then names from Employment like any other job. Somebody with no membership
 * here, or no job, is simply left out, so nothing outside this tenant is said about anybody.
 */
export interface JobsForUsers extends Query {
  readonly queryName: 'identity.jobs-for-users';
  readonly workforceUserIds: readonly string[];
}

export interface UserJob {
  readonly workforceUserId: string;
  readonly membershipId: string;
  readonly employmentId?: string;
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
        found.push({
          workforceUserId,
          membershipId: membership.id,
          ...(link === undefined ? {} : { employmentId: link.employmentId }),
        });
      }
      return success(found);
    }),
});
