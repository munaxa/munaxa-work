import type { Logger } from '@nestjs/common';
import {
  unwrapOrThrow,
  type IdentityDispatcher,
  type MemberPlatformAccountEntry,
  type MemberPlatformAccounts,
} from '@work/identity';
import { currentContext } from '@work/kernel';

/** The Identity accounts of these members of this tenant; another tenant's are simply not found. */
export const accountsOf = async (
  dispatcher: IdentityDispatcher,
  membershipIds: readonly string[],
): Promise<readonly MemberPlatformAccountEntry[]> =>
  unwrapOrThrow(
    await dispatcher.ask<readonly MemberPlatformAccountEntry[], MemberPlatformAccounts>({
      queryName: 'identity.member-platform-accounts',
      membershipIds,
    }),
  );

/** Work's own record of a login request; the correlation id joins it to Identity's audit. */
export const recordLogin = (
  logger: Logger,
  action: string,
  subject: string,
  outcome: string,
): void => {
  const context = currentContext();
  logger.log(
    JSON.stringify({
      event: 'work.employee_login',
      action,
      subject,
      outcome,
      tenantId: context !== undefined && 'tenantId' in context ? context.tenantId : undefined,
      correlationId: context?.correlationId,
    }),
  );
};
