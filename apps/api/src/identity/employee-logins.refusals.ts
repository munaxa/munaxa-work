import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  EMPLOYEE_LOGIN_IS_CALLER,
  EMPLOYMENT_HAS_ANOTHER_LOGIN,
  unwrapOrThrow,
} from '@work/identity';
import type { HandlerFailure, PlatformPrincipal, Result } from '@work/kernel';
import type { Request } from 'express';

import type { AddedLogin, LoginDirectoryEntry } from './identity-accounts.client.js';

/** Refusals and small rules of "Add employee login" (walkthrough C-1, security review 02). */

export interface AddLoginInput {
  readonly employmentId: string;
  /** Undefined: a login with no email address, by employment number only (ADR-0083). */
  readonly email?: string;
  readonly displayName?: string;
  readonly locale?: 'en' | 'ar';
}

export const forbidden = (permission: string): ForbiddenException =>
  new ForbiddenException(`Requires ${permission}.`);

export const hasAnotherLogin = (): ConflictException =>
  new ConflictException({
    message: 'This employment already has a login for a different person.',
    code: 'work.employment_has_login',
  });

/** The caller's own account: never given somebody else's job (security review 02, S2-2). */
export const isCaller = (): ForbiddenException =>
  new ForbiddenException({
    message: 'You cannot add a login for your own account.',
    code: 'work.self_assignment_refused',
  });

/** An account somebody already signs in with is never attached here without their say (S2-2). */
export const alreadyInUse = (): ConflictException =>
  new ConflictException({
    message:
      'This address already signs in to Munaxa. Link the job to that member from their record instead.',
    code: 'work.login_in_use_elsewhere',
  });

/** A refusal from the kernel pipeline, in the module's own translation, codes kept. */
export const unwrap = <T>(result: Result<T, HandlerFailure>): T => {
  if (!result.ok && result.error.kind === 'conflict') {
    if (result.error.reason === EMPLOYMENT_HAS_ANOTHER_LOGIN) throw hasAnotherLogin();
    if (result.error.reason === EMPLOYEE_LOGIN_IS_CALLER) throw isCaller();
  }
  return unwrapOrThrow(result);
};

export const principalOf = (request: Request): PlatformPrincipal | undefined =>
  (request as Request & { principal?: PlatformPrincipal }).principal;

export const sameAddress = (a: string | undefined, b: string | undefined): boolean =>
  a !== undefined && b !== undefined && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Nobody has used this account: the person proves the address by choosing a password. */
export const unused = (added: AddedLogin): boolean =>
  added.result === 'invited' ||
  added.result === 'reinvited' ||
  added.result === 'already-invited' ||
  // A login with no email address holding this job's number: made now, or by an earlier try.
  added.result === 'without-email' ||
  (added.result === 'company-sign-in' && added.created);

/** Postgres unique violation: two requests raced; the loser is told so, never a 500 (M-4). */
export const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';

/**
 * The unique indexes that mean "this job is already someone's" (Addendum 3, I-α): the one-holder
 * index (L-2) and the older per-membership key. Any other unique violation is another race.
 */
const JOB_TAKEN = new Set([
  'employment_link_one_holder_key',
  'employment_link_membership_employment_key',
]);

export const isJobTaken = (error: unknown): boolean =>
  isUniqueViolation(error) &&
  JOB_TAKEN.has(String((error as { readonly constraint?: unknown }).constraint));

/** Another request changed this member at the same moment (a race on a different unique index). */
export const concurrentChange = (): ConflictException =>
  new ConflictException({
    message: 'Another request changed this member a moment ago. Try again.',
    code: 'work.member_conflict',
  });

export const signInOf = (login: LoginDirectoryEntry | undefined): Record<string, unknown> =>
  login === undefined
    ? {
        email: null,
        employeeNumber: null,
        displayName: null,
        emailVerified: false,
        invitationPending: false,
        accountStatus: null,
      }
    : {
        email: login.email,
        employeeNumber: login.employeeNumber,
        displayName: login.displayName,
        emailVerified: login.emailVerified,
        invitationPending: login.invitationPending,
        accountStatus: login.status,
      };
