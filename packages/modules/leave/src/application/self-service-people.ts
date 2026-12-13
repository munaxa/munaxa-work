import { success, type Query, type QueryHandler } from '@work/kernel';

import { LeavePermissions } from './leave-permissions.js';
import { MAX_TEAM, audienceOf } from './self-service-queries.js';
import type { ApprovalCover, EmploymentSummary, LeaveAudiencePort } from './leave-audience-port.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * Who the portal is talking to, and who is on their team — by name, so a portal never shows an
 * employment identifier where a person is meant.
 *
 * **Both answers are about people the caller already has a relationship with**: themself, their
 * own line manager, and their direct reports. The identifiers come from the audience port, never
 * from the caller, and the summary carries a name and an employment number and nothing else — no
 * identifier, no contact, no pay.
 */

export interface ReadMyProfile extends Query {
  readonly queryName: 'leave.my-profile';
}

export interface MyProfileView {
  /** Absent when the sign-in is not linked to an employment yet. The portal says so. */
  readonly employment?: EmploymentSummary;
  readonly manager?: EmploymentSummary;
  /** How many people report to the caller today. Zero for most; the manager portal checks it. */
  readonly directReports: number;
  /** The approvers the caller stands in for now, each with the instant the cover ends. */
  readonly standingInFor?: readonly StandingInFor[];
  /** Who decides for the caller's line manager now, while HR's cover lasts. Name only. */
  readonly managerStandIn?: EmploymentSummary;
}

export interface StandingInFor {
  readonly approver: EmploymentSummary;
  /** The instant the cover ends (excluded): the app shows the day before it. */
  readonly until: Date;
}

/** Summaries in the order asked, `undefined` where an identifier was absent or unresolved. */
const describedInOrder = async (
  dependencies: LeaveDependencies,
  employmentIds: readonly (string | undefined)[],
): Promise<readonly (EmploymentSummary | undefined)[]> => {
  const wanted = employmentIds.filter((id): id is string => id !== undefined);
  const found = wanted.length === 0 ? [] : await audienceOf(dependencies).describe(wanted);

  return employmentIds.map((id) => found.find((summary) => summary.employmentId === id));
};

/** Nobody stands in for more than a handful of approvers at once. */
const MAX_COVERED = 10;

/** Stand-in facts for the caller (owner, 13 Dec 2026), named; empty when the port has none. */
const coverFacts = async (
  dependencies: LeaveDependencies,
  audience: LeaveAudiencePort,
  manager: string | undefined,
): Promise<Pick<MyProfileView, 'standingInFor' | 'managerStandIn'>> => {
  const [covering, managerCover] = await Promise.all([
    audience.coveringFor === undefined ? [] : audience.coveringFor(),
    manager === undefined || audience.standInFor === undefined
      ? undefined
      : audience.standInFor(manager),
  ]);
  const ours: readonly ApprovalCover[] = covering.slice(0, MAX_COVERED);
  const named = await describedInOrder(dependencies, [
    ...ours.map((cover) => cover.employmentId),
    managerCover?.employmentId,
  ]);
  const standingInFor = ours.flatMap((cover, index) => {
    const approver = named[index];
    return approver === undefined ? [] : [{ approver, until: cover.effectiveTo }];
  });
  const managerStandIn = named[ours.length];
  return {
    ...(standingInFor.length === 0 ? {} : { standingInFor }),
    ...(managerStandIn === undefined ? {} : { managerStandIn }),
  };
};

export const readMyProfileHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadMyProfile, MyProfileView> => ({
  queryName: 'leave.my-profile',
  permission: LeavePermissions.readOwn,

  handle: async () => {
    const audience = audienceOf(dependencies);
    const own = await audience.ownEmployment();

    if (own === undefined) return success({ directReports: 0 });

    const manager = await audience.lineManagerOf(own);
    const team = await audience.teamEmployments();
    const [employment, managerSummary] = await describedInOrder(dependencies, [own, manager]);
    const covers = await coverFacts(dependencies, audience, manager);

    return success({
      directReports: Math.min(team.length, MAX_TEAM),
      ...covers,
      ...(employment === undefined ? {} : { employment }),
      ...(managerSummary === undefined ? {} : { manager: managerSummary }),
    });
  },
});

export interface ReadTeamMembers extends Query {
  readonly queryName: 'leave.team-members';
}

export interface TeamMembersView {
  readonly items: readonly EmploymentSummary[];
}

export const readTeamMembersHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadTeamMembers, TeamMembersView> => ({
  queryName: 'leave.team-members',
  permission: LeavePermissions.readTeam,

  handle: async () => {
    const audience = audienceOf(dependencies);
    const team = (await audience.teamEmployments()).slice(0, MAX_TEAM);

    return success({ items: team.length === 0 ? [] : await audience.describe(team) });
  },
});
