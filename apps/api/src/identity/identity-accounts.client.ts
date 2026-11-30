import {
  IdentityWorkRolesClient,
  isRecord,
  isString,
  type WorkRoleCall,
} from './work-roles.client.js';

/**
 * Identity's organisation account routes, as Work's API calls them for a company administrator
 * ("Add employee login", walkthrough C-1; contract in Identity's
 * `docs/runbooks/organisation-roles.md`, "Accounts").
 *
 * The same caller as the role routes: the administrator's own bearer token and Work's product
 * credential, so Identity decides as that person, in their own organisation, and audits it. Work
 * never chooses a password and never sees one: Identity makes the account unusable until the
 * person follows the emailed link, which also marks their address checked.
 *
 * Every answer is read strictly; anything Identity does not document is
 * `503 work.identity_unavailable`, never a guess.
 */

export type LoginResult =
  'invited' | 'reinvited' | 'already-invited' | 'exists' | 'company-sign-in';

export interface AddedLogin {
  readonly accountId: string;
  readonly result: LoginResult;
  readonly emailVerified: boolean;
  readonly created: boolean;
  /** Whether this call gave the role (false: the account held it already). */
  readonly roleChanged?: boolean;
}

export interface LoginDirectoryEntry {
  readonly accountId: string;
  readonly email: string;
  readonly displayName: string | null;
  readonly status: string;
  readonly emailVerified: boolean;
  readonly invitationPending: boolean;
}

export interface NewLogin {
  readonly email: string;
  readonly displayName?: string;
  readonly locale?: 'en' | 'ar';
  readonly role: string;
}

const RESULTS: ReadonlySet<string> = new Set([
  'invited',
  'reinvited',
  'already-invited',
  'exists',
  'company-sign-in',
]);

const addedFrom = (body: unknown): AddedLogin | undefined =>
  isRecord(body) &&
  isString(body.accountId) &&
  isString(body.result) &&
  RESULTS.has(body.result) &&
  typeof body.emailVerified === 'boolean' &&
  typeof body.created === 'boolean'
    ? {
        accountId: body.accountId,
        result: body.result as LoginResult,
        emailVerified: body.emailVerified,
        created: body.created,
        ...(isRecord(body.role) && typeof body.role.changed === 'boolean'
          ? { roleChanged: body.role.changed }
          : {}),
      }
    : undefined;

const entryFrom = (entry: unknown): LoginDirectoryEntry | undefined => {
  if (!isRecord(entry)) return undefined;
  const { accountId, email, displayName, status, emailVerified, invitationPending } = entry;
  if (!isString(accountId) || !isString(email) || !isString(status)) return undefined;
  if (typeof emailVerified !== 'boolean' || typeof invitationPending !== 'boolean')
    return undefined;
  if (displayName !== null && !isString(displayName)) return undefined;
  return { accountId, email, displayName, status, emailVerified, invitationPending };
};

const directoryFrom = (body: unknown): readonly LoginDirectoryEntry[] | undefined => {
  if (!isRecord(body) || !Array.isArray(body.accounts)) return undefined;
  const entries: LoginDirectoryEntry[] = [];
  for (const raw of body.accounts as unknown[]) {
    const entry = entryFrom(raw);
    if (entry === undefined) return undefined;
    entries.push(entry);
  }
  return entries;
};

const resentFrom = (body: unknown): { readonly accountId: string } | undefined =>
  isRecord(body) && isString(body.accountId) && body.result === 'reinvited'
    ? { accountId: body.accountId }
    : undefined;

const withdrawnFrom = (
  body: unknown,
): { readonly accountId: string; readonly rolesRemoved: readonly string[] } | undefined =>
  isRecord(body) &&
  isString(body.accountId) &&
  body.revoked === true &&
  Array.isArray(body.rolesRemoved) &&
  (body.rolesRemoved as unknown[]).every(isString)
    ? { accountId: body.accountId, rolesRemoved: body.rolesRemoved as string[] }
    : undefined;

export class IdentityAccountsClient extends IdentityWorkRolesClient {
  /** Add (invite or link) a sign-in in the administrator's organisation, with a Work role. */
  public async addLogin(call: WorkRoleCall, login: NewLogin): Promise<AddedLogin> {
    return this.call('POST', 'accounts', call, addedFrom, {
      email: login.email,
      role: login.role,
      ...(login.displayName === undefined ? {} : { displayName: login.displayName }),
      ...(login.locale === undefined ? {} : { locale: login.locale }),
    });
  }

  /** Who these accounts are; unknown ids, and other organisations' ids, are left out. */
  public async directory(
    call: WorkRoleCall,
    accountIds: readonly string[],
  ): Promise<readonly LoginDirectoryEntry[]> {
    if (accountIds.length === 0) return [];
    const ids = accountIds.map((id) => encodeURIComponent(id)).join(',');
    return this.call('GET', `accounts?ids=${ids}`, call, directoryFrom);
  }

  public async resendInvitation(call: WorkRoleCall, accountId: string): Promise<void> {
    await this.call(
      'POST',
      `accounts/${encodeURIComponent(accountId)}/invitation`,
      call,
      resentFrom,
    );
  }

  public async withdrawInvitation(
    call: WorkRoleCall,
    accountId: string,
  ): Promise<{ readonly rolesRemoved: readonly string[] }> {
    return this.call(
      'DELETE',
      `accounts/${encodeURIComponent(accountId)}/invitation`,
      call,
      withdrawnFrom,
    );
  }
}
