import { UnprocessableEntityException } from '@nestjs/common';
import { currentContext } from '@work/kernel';
import type { Request } from 'express';

/**
 * The rules "Remove from company" checks before anything changes (owner, 16 Dec 2026; security
 * review of work#180 M-1, L-1). Identity's role removal has no self rule of its own, so oneself is
 * refused here; a protected account (the owner's by default) is refused whatever it holds now.
 */

/** The administrator role: never removed this way (Identity keeps the last one; Munaxa staff help). */
export const ADMINISTRATOR_ROLE = 'work-org-admin';
/** An employee's sign-in: they leave through their employment, never through this button. */
export const EMPLOYEE_ROLE = 'work-employee';

/** The owner's account by default (owner rule, 16 Dec 2026); a deployment may name more. */
const DEFAULT_PROTECTED = 'admin.tamer@munaxa.com';

/** The protected sign-ins, lower-cased: addresses or Identity account ids. */
export const protectedAccounts = (list: string | undefined): ReadonlySet<string> =>
  new Set(
    (list ?? DEFAULT_PROTECTED)
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry !== ''),
  );

/** Whether the caller is acting on their own membership or account. */
export const isOwn = (request: Request, membershipId: string, platformUserId: string): boolean => {
  const context = currentContext();
  const own = context !== undefined && 'membershipId' in context ? context.membershipId : undefined;
  const principal = (request as Request & { principal?: { platformUserId?: string } }).principal;
  return own === membershipId || principal?.platformUserId === platformUserId;
};

export const refused = (code: string, message: string): UnprocessableEntityException =>
  new UnprocessableEntityException({ message, code });

/** What is refused before anything changes, given who they are and the roles they hold now. */
export const refusalFor = (
  held: { readonly identifier: string; readonly keys: readonly string[] },
  platformUserId: string,
  guarded: ReadonlySet<string>,
): UnprocessableEntityException | undefined => {
  if (guarded.has(held.identifier.toLowerCase()) || guarded.has(platformUserId.toLowerCase())) {
    return refused('work.remove_protected', 'This account is protected and cannot be removed.');
  }
  if (held.keys.includes(ADMINISTRATOR_ROLE)) {
    return refused(
      'work.remove_administrator',
      'An administrator cannot be removed. Take away the administrator role first, if another administrator remains.',
    );
  }
  if (held.keys.includes(EMPLOYEE_ROLE)) {
    return refused(
      'work.remove_has_job',
      'This person is an employee. End their employment instead.',
    );
  }
  return undefined;
};
