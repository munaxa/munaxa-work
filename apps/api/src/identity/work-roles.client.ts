import { HttpException, HttpStatus } from '@nestjs/common';
import type { PlatformAuthenticationConfiguration } from '@work/config';

/**
 * Identity's organisation role routes, as Work's API calls them for a company administrator
 * (Work ADR-0081, Identity ADR-0009; contract in Identity's `docs/runbooks/organisation-roles.md`).
 *
 * **Work owns no role.** A Work role is Identity's: Identity stores it, decides who may give it
 * (fresh, from its own database, not from the token), audits the change, refuses one that would
 * make the person's session cookie too large, and refuses an administrator who would remove their
 * own last administration role. This client forwards the administrator's own bearer token, so
 * Identity decides as that person and nobody else.
 *
 * **Work also says it is Work** (review M-4). A token on its own is something every service the
 * person used has seen; with `IDENTITY_PRODUCT_CREDENTIAL` configured, every call also carries
 * Work's product credential (`x-munaxa-product-credential`), and an Identity that requires one
 * refuses a caller without it. The credential is a deployment secret and never logged.
 *
 * **What Work adds is the tenant.** The account is never taken from the caller: it is found from a
 * membership of the current tenant (`identity.member-platform-account`) before this is called.
 *
 * **Every failure is a refusal, never a guess.** A timeout, a network error, an unreadable body or
 * an answer Identity does not document is `503 work.identity_unavailable`.
 */

export interface WorkRoleDefinition {
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  /** Holding it makes Identity ask for a second factor at the person's next sign-in. */
  readonly requiresMfa: boolean;
}

export interface MemberWorkRoles {
  readonly accountId: string;
  readonly identifier: string;
  readonly status: string;
  readonly roles: readonly { readonly key: string; readonly assignedAt: string }[];
}

/** One administrator's call: their own token, and the correlation id Identity's audit carries. */
export interface WorkRoleCall {
  readonly bearer: string;
  readonly correlationId?: string;
}

export interface WorkRoleChange {
  readonly accountId: string;
  readonly role: string;
  /** False when it was already held (give) or already not held (take away). */
  readonly changed: boolean;
}

/** Identity's refusal codes, and what Work answers for each. Anything else is unavailability. */
const REFUSALS: Readonly<Record<string, readonly [number, string, string]>> = {
  AUTH_UNAUTHENTICATED: [401, 'work.session_inactive', 'Your session has ended. Sign in again.'],
  AUTH_MFA_REQUIRED: [
    403,
    'work.mfa_required',
    'Changing roles needs two-step verification. Sign in again with it.',
  ],
  AUTH_FORBIDDEN: [
    403,
    'work.role_administration_forbidden',
    'Your account does not administer Munaxa Work roles.',
  ],
  INVALID_REQUEST: [400, 'work.invalid_request', 'The role key is not valid.'],
  ACCOUNT_NOT_FOUND: [404, 'work.member_not_found', 'No such member.'],
  ROLE_NOT_FOUND: [404, 'work.role_not_found', 'No such Munaxa Work role.'],
  ACCOUNT_DISABLED: [
    409,
    'work.member_account_disabled',
    "The member's sign-in account is not active, so no role can be given.",
  ],
  LAST_ADMINISTRATOR: [
    409,
    'work.last_administrator',
    'This would leave the organisation without an administrator.',
  ],
  SELF_ASSIGNMENT: [
    403,
    'work.self_assignment_refused',
    'You cannot give yourself a role. Ask another administrator.',
  ],
  SEGREGATION_OF_DUTIES: [
    409,
    'work.segregation_of_duties',
    'This member would then both prepare and approve the same work. Remove the other role first.',
  ],
  REAUTHENTICATION_REQUIRED: [
    403,
    'work.reauthentication_required',
    'Giving this role needs you to confirm it is you. Verify again and retry.',
  ],
  PRODUCT_CREDENTIAL_REQUIRED: [
    503,
    'work.role_administration_unavailable',
    'Role administration is not set up for this deployment.',
  ],
  ORGANISATION_API_DISABLED: [
    503,
    'work.role_administration_unavailable',
    'Role administration is not set up for this deployment.',
  ],
  ROLE_ASSIGNMENT_TOO_LARGE: [
    422,
    'work.role_assignment_too_large',
    'This member already holds too many roles to add another. Remove one first.',
  ],
  // The account routes (walkthrough C-1).
  INVALID_EMAIL: [400, 'work.invalid_email', 'That is not an email address a login can use.'],
  // One answer for three reasons Identity does not distinguish, so neither does Work.
  ACCOUNT_UNAVAILABLE: [
    409,
    'work.login_unavailable',
    'This address cannot be given a login here. Use the person’s own work address.',
  ],
  ACCOUNT_IN_USE: [
    409,
    'work.login_in_use',
    'This person has already chosen a password, so there is no invitation to send or withdraw.',
  ],
  NEW_ACCOUNT_LIMIT: [
    429,
    'work.login_daily_limit',
    'This company has added as many new logins as it can today. Try again tomorrow.',
  ],
  INVITED_RECENTLY: [
    429,
    'work.invited_recently',
    'An invitation went to this address a few minutes ago. Wait ten minutes before sending another.',
  ],
  INVITATION_NOT_SENT: [
    503,
    'work.invitation_not_sent',
    'The invitation email could not be sent. Try again shortly.',
  ],
  // Two-step reset (Identity `organisation-roles.md`, "Two-step reset").
  MFA_NOT_ENROLLED: [
    409,
    'work.two_step_not_enrolled',
    'This person has not set up two-step sign-in, so there is nothing to reset.',
  ],
  SELF_RESET: [
    403,
    'work.two_step_self_reset',
    'You cannot reset your own two-step sign-in. Use a recovery code, or ask another administrator.',
  ],
  ACCOUNT_ELSEWHERE: [
    409,
    'work.two_step_reset_elsewhere',
    'This person also signs in to another organisation, so Munaxa support resets their two-step sign-in.',
  ],
  RESET_DAILY_LIMIT: [
    429,
    'work.two_step_reset_limit',
    'This company has reset as many two-step sign-ins as it can today. Try again tomorrow.',
  ],
  TWO_STEP_RESET_UNAVAILABLE: [
    503,
    'work.two_step_reset_unavailable',
    'Two-step reset is not available on this deployment.',
  ],
  SECOND_ADMINISTRATOR_REQUIRED: [
    403,
    'work.two_step_reset_second_admin',
    'Another administrator asked for this reset. A different administrator, who was not made one by them, must confirm it.',
  ],
  // Employee numbers and setup codes (Identity ADR-0015, Work ADR-0083).
  INVALID_EMPLOYEE_NUMBER: [
    400,
    'work.invalid_employee_number',
    'That employment number cannot be used to sign in.',
  ],
  EMPLOYEE_NUMBER_TAKEN: [
    409,
    'work.employee_number_taken',
    'Another sign-in in this company already uses this employment number.',
  ],
  EMPLOYEE_NUMBER_REQUIRED: [
    409,
    'work.employee_number_required',
    'This person has no email address, so they always sign in with their employment number.',
  ],
  ACCOUNT_HAS_EMAIL: [
    409,
    'work.setup_code_has_email',
    'This person has an email address. They reset their password with “Forgot your password?” instead.',
  ],
  PRIVILEGED_ACCOUNT: [
    409,
    'work.setup_code_privileged',
    'This person holds, or recently held, an administrator or approver role, so Munaxa support gives their setup code.',
  ],
  SETUP_CODE_DAILY_LIMIT: [
    429,
    'work.setup_code_limit',
    'This company has given as many setup codes as it can today. Try again tomorrow.',
  ],
  SETUP_CODE_UNAVAILABLE: [
    503,
    'work.setup_code_unavailable',
    'Setup codes are not available on this deployment right now.',
  ],
};

export const isString = (value: unknown): value is string => typeof value === 'string';
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const unavailable = (): HttpException =>
  new HttpException(
    {
      message: 'Identity could not answer. Try again shortly.',
      code: 'work.identity_unavailable',
    },
    HttpStatus.SERVICE_UNAVAILABLE,
  );

/** Identity's own named 429s keep their meaning; any other 429 is a rate limit. */
const NAMED_LIMITS: ReadonlySet<string> = new Set([
  'INVITED_RECENTLY',
  'NEW_ACCOUNT_LIMIT',
  'RESET_DAILY_LIMIT',
  'SETUP_CODE_DAILY_LIMIT',
]);

const refusalFrom = (status: number, body: unknown): HttpException => {
  const code = isRecord(body) && isString(body.code) ? body.code : undefined;
  if (status === Number(HttpStatus.TOO_MANY_REQUESTS) && !NAMED_LIMITS.has(code ?? '')) {
    return new HttpException(
      { message: 'Too many requests. Try again shortly.', code: 'work.rate_limited' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  const mapped = code === undefined ? undefined : REFUSALS[code];
  if (mapped === undefined) return unavailable();
  const [answer, workCode, message] = mapped;
  return new HttpException({ message, code: workCode }, answer);
};

const definitionsFrom = (body: unknown): readonly WorkRoleDefinition[] | undefined => {
  if (!isRecord(body) || !Array.isArray(body.roles)) return undefined;
  const roles: WorkRoleDefinition[] = [];
  for (const role of body.roles as unknown[]) {
    if (!isRecord(role) || !isString(role.key) || !isString(role.name)) return undefined;
    if (typeof role.requiresMfa !== 'boolean') return undefined;
    const description = isString(role.description) ? role.description : null;
    roles.push({ key: role.key, name: role.name, description, requiresMfa: role.requiresMfa });
  }
  return roles;
};

const memberRolesFrom = (body: unknown): MemberWorkRoles | undefined => {
  if (!isRecord(body) || !Array.isArray(body.roles)) return undefined;
  const { accountId, identifier, status } = body;
  if (!isString(accountId) || !isString(identifier) || !isString(status)) return undefined;
  const roles: { key: string; assignedAt: string }[] = [];
  for (const role of body.roles as unknown[]) {
    if (!isRecord(role) || !isString(role.key) || !isString(role.assignedAt)) return undefined;
    roles.push({ key: role.key, assignedAt: role.assignedAt });
  }
  return { accountId, identifier, status, roles };
};

const changeFrom = (body: unknown): WorkRoleChange | undefined =>
  isRecord(body) &&
  isString(body.accountId) &&
  isString(body.role) &&
  typeof body.changed === 'boolean'
    ? { accountId: body.accountId, role: body.role, changed: body.changed }
    : undefined;

/** Identity's own grammar for a role key; anything else never leaves Work. */
export const WORK_ROLE_KEY = /^work-[a-z0-9-]{1,59}$/;

/**
 * Where Identity's organisation role routes for Work are, from the deployment's configuration:
 * beside the introspection route (`…/api/auth/introspect` → `…/api/auth/organisation/…`), whether
 * or not that URL was written with a trailing slash (review I-4), or at the issuer without one.
 */
export const workRolesBaseFrom = (configuration: PlatformAuthenticationConfiguration): string => {
  if (configuration.revocation.kind !== 'introspect') {
    return new URL('/api/auth/organisation/products/work/', configuration.issuer).toString();
  }
  const introspection = new URL(configuration.revocation.url);
  introspection.pathname = introspection.pathname.replace(/\/+$/, '');
  introspection.search = '';
  introspection.hash = '';
  return new URL('organisation/products/work/', introspection).toString();
};

export const PRODUCT_CREDENTIAL_HEADER = 'x-munaxa-product-credential';

export class IdentityWorkRolesClient {
  public constructor(
    private readonly base: string,
    private readonly timeoutMs: number,
    private readonly send: typeof fetch = globalThis.fetch,
    /** Work's product credential, when the deployment configured one (M-4). */
    private readonly productCredential?: string,
  ) {}

  public async roles(call: WorkRoleCall): Promise<readonly WorkRoleDefinition[]> {
    return this.call('GET', 'roles', call, definitionsFrom);
  }

  public async memberRoles(call: WorkRoleCall, accountId: string): Promise<MemberWorkRoles> {
    return this.call(
      'GET',
      `members/${encodeURIComponent(accountId)}/roles`,
      call,
      memberRolesFrom,
    );
  }

  public async change(
    method: 'PUT' | 'DELETE',
    call: WorkRoleCall,
    accountId: string,
    role: string,
  ): Promise<WorkRoleChange> {
    const path = `members/${encodeURIComponent(accountId)}/roles/${encodeURIComponent(role)}`;
    return this.call(method, path, call, changeFrom);
  }

  private headersFor(call: WorkRoleCall, json: boolean): Record<string, string> {
    return {
      authorization: `Bearer ${call.bearer}`,
      accept: 'application/json',
      ...(json ? { 'content-type': 'application/json' } : {}),
      ...(call.correlationId === undefined ? {} : { 'x-correlation-id': call.correlationId }),
      ...(this.productCredential === undefined
        ? {}
        : { [PRODUCT_CREDENTIAL_HEADER]: this.productCredential }),
    };
  }

  protected async call<T>(
    method: string,
    path: string,
    call: WorkRoleCall,
    read: (body: unknown) => T | undefined,
    payload?: Readonly<Record<string, unknown>>,
  ): Promise<T> {
    let response: Response;
    let body: unknown;
    try {
      response = await this.send(new URL(path, this.base), {
        method,
        headers: this.headersFor(call, payload !== undefined),
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      body = await response.json();
    } catch {
      throw unavailable();
    }
    if (!response.ok) throw refusalFrom(response.status, body);
    const value = read(body);
    if (value === undefined) throw unavailable();
    return value;
  }
}
