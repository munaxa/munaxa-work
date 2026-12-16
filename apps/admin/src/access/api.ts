import { apiOutcome, type ApiOutcome } from '../shell/api-request';

import { loadSignIns, type MemberSignIn } from './sign-ins';

/**
 * What the Roles screens read (walkthrough C-1 follow-up): the members of this company, the Munaxa
 * Work roles Identity offers, and the roles one member holds.
 *
 * Roles are Identity's, reached through Work's `/identity/work-roles` routes, which forward the
 * administrator's own session (munaxa-work#67). Members and their names are Work's own membership
 * records. Every read is the signed-in person's, so somebody who does not administer members is
 * refused by the API, not by this screen.
 */

export const ROLES_PERMISSION = 'identity.membership.manage';
export const ROLES_UNAVAILABLE = 'work.role_administration_unavailable';

export interface WorkRole {
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  readonly requiresMfa: boolean;
}

export interface HeldRole {
  readonly key: string;
  readonly assignedAt?: string;
}

export interface MemberRoles {
  readonly membershipId: string;
  readonly identifier?: string;
  readonly status?: string;
  readonly roles: readonly HeldRole[];
}

export interface Member {
  readonly id: string;
  readonly status: string;
  readonly joinedAt?: string;
  readonly displayName?: Readonly<Record<string, string>>;
  readonly jobTitle?: Readonly<Record<string, string>>;
  /** How they sign in, when the reader may see it (munaxa-work#73). */
  readonly signIn?: MemberSignIn;
}

interface Membership {
  readonly id: string;
  readonly status: string;
  readonly joinedAt?: string;
}

/** A job this member holds through Identity's employment link. */
export interface JobLink {
  readonly id: string;
  readonly employmentId: string;
  readonly isPrimary: boolean;
  readonly status: string;
}

export interface PortalOpen {
  readonly portal: string;
  readonly status: string;
}

interface Description {
  readonly membership?: Membership;
  readonly employments?: readonly JobLink[];
  readonly portals?: readonly PortalOpen[];
  readonly profile?: {
    readonly displayName?: Readonly<Record<string, string>>;
    readonly jobTitle?: Readonly<Record<string, string>>;
  };
}

interface Page<TItem> {
  readonly items?: readonly TItem[];
  readonly total?: number;
}

export const PAGE_SIZE = 25;

const memberOf = (
  membership: Membership,
  description: Description | undefined,
  signIn?: MemberSignIn,
): Member => ({
  id: membership.id,
  ...(signIn === undefined ? {} : { signIn }),
  status: membership.status,
  ...(membership.joinedAt === undefined ? {} : { joinedAt: membership.joinedAt }),
  ...(description?.profile?.displayName === undefined
    ? {}
    : { displayName: description.profile.displayName }),
  ...(description?.profile?.jobTitle === undefined
    ? {}
    : { jobTitle: description.profile.jobTitle }),
});

const describe = async (membershipId: string): Promise<Description | undefined> => {
  const answer = await apiOutcome<Description>(`/identity/members/${membershipId}`);
  return answer.kind === 'ok' ? answer.value : undefined;
};

export interface MemberList {
  readonly members: readonly Member[];
  readonly total: number;
}

/**
 * One page of members, each with the name on their business profile.
 *
 * The membership list carries no names (Identity keeps them on the profile), so each row is
 * described once. A page is 25, so this is 25 reads in parallel, and none of them counts against
 * the role-call limit.
 */
export const loadMembers = async (page: number): Promise<ApiOutcome<MemberList>> => {
  const listed = await apiOutcome<Page<Membership>>(
    `/identity/members?page=${String(page)}&pageSize=${String(PAGE_SIZE)}`,
  );
  if (listed.kind !== 'ok') return listed;
  // Somebody removed from the company (owner, 16 Dec 2026) has left: they are off this list.
  const all = listed.value.items ?? [];
  const memberships = all.filter((membership) => membership.status !== 'ended');
  const [descriptions, signIns] = await Promise.all([
    Promise.all(memberships.map((membership) => describe(membership.id))),
    loadSignIns(memberships.map((membership) => membership.id)),
  ]);
  return {
    kind: 'ok',
    value: {
      members: memberships.map((membership, index) =>
        memberOf(membership, descriptions[index], signIns.get(membership.id)),
      ),
      total: (listed.value.total ?? all.length) - (all.length - memberships.length),
    },
  };
};

export interface MemberAccess {
  readonly member: Member | undefined;
  /** The member's current jobs and open portals; undefined when the description was refused. */
  readonly jobs: readonly JobLink[] | undefined;
  readonly portals: readonly PortalOpen[];
  readonly signIn: MemberSignIn | undefined;
  readonly catalogue: ApiOutcome<{ readonly roles: readonly WorkRole[] }>;
  readonly held: ApiOutcome<MemberRoles>;
}

/** One member, the roles on offer, and the roles they hold: three reads, together. */
export const loadMemberAccess = async (membershipId: string): Promise<MemberAccess> => {
  const [description, catalogue, held, signIns] = await Promise.all([
    describe(membershipId),
    apiOutcome<{ readonly roles: readonly WorkRole[] }>('/identity/work-roles'),
    apiOutcome<MemberRoles>(`/identity/members/${membershipId}/work-roles`),
    loadSignIns([membershipId]),
  ]);
  return {
    member:
      description?.membership === undefined
        ? undefined
        : memberOf(description.membership, description, signIns.get(membershipId)),
    signIn: signIns.get(membershipId),
    jobs: description?.employments?.filter((link) => link.status === 'linked'),
    portals: (description?.portals ?? []).filter((portal) => portal.status === 'granted'),
    catalogue,
    held,
  };
};

/** Identity's organisation API is not configured here yet: say so, rather than show a fault. */
export const notSetUp = (answer: ApiOutcome<unknown>): boolean =>
  answer.kind === 'unavailable' && answer.code === ROLES_UNAVAILABLE;

/** The Work roles this company offers, for "Invite a colleague" (walkthrough E2). */
export const loadRoleCatalogue = async (): Promise<readonly WorkRole[]> => {
  const answer = await apiOutcome<{ readonly roles: readonly WorkRole[] }>('/identity/work-roles');
  return answer.kind === 'ok' ? answer.value.roles : [];
};

/** The roles each member on a page holds, by membership; a member whose read failed is absent. */
export const loadHeldRoles = async (
  members: readonly Member[],
): Promise<ReadonlyMap<string, readonly HeldRole[]>> => {
  const answers = await Promise.all(
    members.map((member) => apiOutcome<MemberRoles>(`/identity/members/${member.id}/work-roles`)),
  );
  return new Map(
    members.flatMap((member, index) => {
      const answer = answers[index];
      return answer?.kind === 'ok' ? [[member.id, answer.value.roles] as const] : [];
    }),
  );
};

/** Extra permissions beside a person's roles (owner, 13 Dec 2026) are the `work-extra-` roles. */
export const isExtra = (key: string): boolean => key.startsWith('work-extra-');

/** "Munaxa Work - HR officer" -> "HR officer"; "Munaxa Work - extra: issue letters" -> "Issue letters". */
export const shortRoleName = (role: WorkRole): string => {
  const plain = role.name.replace(/^Munaxa Work\s*-\s*/u, '').replace(/^extra:\s*/u, '');
  return plain.charAt(0).toUpperCase() + plain.slice(1);
};
