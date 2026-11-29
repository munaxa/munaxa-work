import { success, type Query, type QueryHandler } from '@work/kernel';

import { LeavePermissions } from './leave-permissions.js';
import { MAX_TEAM, audienceOf } from './self-service-queries.js';
import type { EmploymentSummary } from './leave-audience-port.js';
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
}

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

    return success({
      directReports: Math.min(team.length, MAX_TEAM),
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

/** Summaries in the order asked, `undefined` where an identifier was absent or unresolved. */
const describedInOrder = async (
  dependencies: LeaveDependencies,
  employmentIds: readonly (string | undefined)[],
): Promise<readonly (EmploymentSummary | undefined)[]> => {
  const wanted = employmentIds.filter((id): id is string => id !== undefined);
  const found = wanted.length === 0 ? [] : await audienceOf(dependencies).describe(wanted);

  return employmentIds.map((id) => found.find((summary) => summary.employmentId === id));
};
