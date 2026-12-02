import { NotFoundException } from '@nestjs/common';
import {
  unwrapOrThrow,
  type EmploymentLogin,
  type EmploymentLoginEntry,
  type IdentityDispatcher,
} from '@work/identity';

import { accountsOf } from './employee-logins.accounts.js';
import { forbidden } from './employee-logins.refusals.js';
import type { IdentityAccountsClient } from './identity-accounts.client.js';
import type { roleCallFor } from './work-role-calls.js';

/**
 * Employment numbers as sign-in numbers, and setup codes (ADR-0083, Identity ADR-0015, owner
 * request and decision of 2 Dec 2026). The caller's permission is checked by
 * `EmployeeLoginsService` before any of these runs; Identity decides again and audits.
 */

export interface NumberCalls {
  readonly dispatcher: IdentityDispatcher;
  readonly identity: IdentityAccountsClient;
  readonly call: ReturnType<typeof roleCallFor>;
  readonly record: (action: string, subject: string, outcome: string) => void;
}

const notFound = (): NotFoundException =>
  new NotFoundException({ message: 'No such employment.', code: 'work.employment_not_found' });

/** The job's employment number, which is also the number its login signs in with. */
export const employmentNumberOf = async (
  dispatcher: IdentityDispatcher,
  employmentId: string,
): Promise<string> => {
  const found = await dispatcher.ask<
    { readonly employment?: { readonly employmentNumber?: unknown } },
    { readonly queryName: string; readonly employmentId: string }
  >({ queryName: 'employment.read-employment', employmentId });
  if (found.ok) {
    const number = found.value.employment?.employmentNumber;
    if (typeof number === 'string' && number !== '') return number;
    throw notFound();
  }
  if (found.error.kind === 'forbidden') throw forbidden(found.error.permission);
  throw notFound();
};

/**
 * A setup code for a member with no email address (owner decision 2 Dec 2026): shown once to the
 * administrator, who hands it to the person. Identity decides who may and audits it; Work adds only
 * the tenant: the account is this tenant's member's, never one the caller names.
 */
export const issueSetupCode = async (
  calls: NumberCalls,
  membershipId: string,
): Promise<Record<string, unknown>> => {
  const [account] = await accountsOf(calls.dispatcher, [membershipId]);
  if (account === undefined) throw new NotFoundException('No such membership.');
  const issued = await calls.identity.setupCode(calls.call, account.platformUserId);
  calls.record('setup-code', membershipId, 'issued');
  return {
    membershipId,
    code: issued.code,
    expiresAt: issued.expiresAt,
    organisation: issued.organisation,
    employeeNumber: issued.employeeNumber,
  };
};

/**
 * Let the person who holds this job sign in with its employment number as well: for a login added
 * before employee numbers, or after a rehire gave the job a new number.
 */
export const useEmploymentNumber = async (
  calls: NumberCalls,
  employmentId: string,
): Promise<Record<string, unknown>> => {
  const employeeNumber = await employmentNumberOf(calls.dispatcher, employmentId);
  const holder = unwrapOrThrow(
    await calls.dispatcher.ask<EmploymentLoginEntry | null, EmploymentLogin>({
      queryName: 'identity.employment-login',
      employmentId,
    }),
  );
  if (holder === null) {
    throw new NotFoundException({
      message: 'This job has no login yet.',
      code: 'work.employment_has_no_login',
    });
  }
  const set = await calls.identity.setEmployeeNumber(
    calls.call,
    holder.platformUserId,
    employeeNumber,
  );
  calls.record('employee-number', employmentId, set.changed ? 'set' : 'unchanged');
  return { employmentId, membershipId: holder.membershipId, employeeNumber, changed: set.changed };
};
