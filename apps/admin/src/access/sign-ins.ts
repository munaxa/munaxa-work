import { apiOutcome } from '../shell/api-request';
import { holds, type SessionProfile } from '../shell/session-profile';

/**
 * How each member signs in (munaxa-work#73): their address, whether they have used the invitation,
 * and whether Identity still holds an open one. Read with `identity.membership.read`; somebody who
 * may not read it simply sees no addresses, never an error in place of the list.
 */

/**
 * Giving a new hire a login: the "Employee login" card, resend, withdraw and setup codes
 * (walkthrough F5). The organisation administrator, the HR administrator and the HR officer hold it.
 */
export const LOGIN_PERMISSION = 'identity.employee-login.manage';
/**
 * Resetting a member's two-step sign-in, giving a setup code and a sign-in number stay with whoever
 * administers members (security review of walkthrough F5).
 */
export const RESET_PERMISSION = 'identity.membership.manage';

export interface MemberSignIn {
  readonly membershipId: string;
  readonly membershipStatus?: string;
  readonly email: string | null;
  /** The employment number they sign in with, with the organisation (ADR-0083). */
  readonly employeeNumber?: string | null;
  readonly displayName: string | null;
  readonly emailVerified?: boolean;
  readonly invitationPending?: boolean;
  readonly accountStatus?: string;
}

/** The API takes up to 100 identifiers in one read; a page of members is 25. */
const BATCH = 100;

export const loadSignIns = async (
  membershipIds: readonly string[],
): Promise<ReadonlyMap<string, MemberSignIn>> => {
  if (membershipIds.length === 0) return new Map();
  const batches: string[][] = [];
  for (let start = 0; start < membershipIds.length; start += BATCH) {
    batches.push(membershipIds.slice(start, start + BATCH));
  }
  const answers = await Promise.all(
    batches.map((ids) =>
      apiOutcome<{ readonly members?: readonly MemberSignIn[] }>(
        `/identity/member-sign-ins?membershipIds=${ids.map(encodeURIComponent).join(',')}`,
      ),
    ),
  );
  return new Map(
    answers.flatMap((answer) =>
      answer.kind === 'ok'
        ? (answer.value.members ?? []).map((member) => [member.membershipId, member] as const)
        : [],
    ),
  );
};

/** Whether a job already has a login, and whose (`GET /identity/employments/{id}/login`). */
export type EmploymentLogin =
  | { readonly employmentId: string; readonly hasLogin: false }
  | ({ readonly employmentId: string; readonly hasLogin: true } & MemberSignIn);

/**
 * The job's login, asked only of somebody who could add one: nobody else sees the card. When the
 * read is refused or fails, the card offers the form, and the API's one-login-per-job rule still
 * holds.
 */
export const loadEmploymentLogin = async (
  employmentId: string,
  profile: SessionProfile | undefined,
): Promise<EmploymentLogin | undefined> => {
  if (!holds(profile, LOGIN_PERMISSION)) return undefined;
  const answer = await apiOutcome<EmploymentLogin>(
    `/identity/employments/${encodeURIComponent(employmentId)}/login`,
  );
  return answer.kind === 'ok' ? answer.value : undefined;
};

/** What Identity did when a login was added, as the message key the person reads. */
const LOGIN_RESULT: Readonly<Record<string, string>> = {
  invited: 'admin.result.login.invited',
  reinvited: 'admin.result.login.reinvited',
  'already-invited': 'admin.result.login.alreadyInvited',
  exists: 'admin.result.login.exists',
  'company-sign-in': 'admin.result.login.companySignIn',
  'without-email': 'admin.result.login.withoutEmail',
};

export const loginResultKey = (login: string | undefined): string =>
  (login === undefined ? undefined : LOGIN_RESULT[login]) ?? 'admin.result.login.invited';

/** What Identity did when a colleague was invited (walkthrough E2). */
export const colleagueResultKey = (login: string | undefined): string =>
  login === 'exists' || login === 'company-sign-in'
    ? 'admin.result.colleague.exists'
    : login === 'already-invited'
      ? 'admin.result.login.alreadyInvited'
      : 'admin.result.colleague.invited';
