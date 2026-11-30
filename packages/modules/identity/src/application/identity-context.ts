import {
  actorSubjectOf,
  currentContext,
  currentTenantId,
  err,
  isSystemContext,
  rejected,
  type EventOrigin,
  type HandlerFailure,
  type Result,
} from '@work/kernel';

import type { IdentityRejection } from '../domain/identity-rejection.js';

/**
 * The small translations every handler in this module needs: the ambient execution context into
 * an event origin, and a domain rejection into a pipeline failure.
 *
 * They live here rather than in each handler because both are the kind of thing written
 * correctly nineteen times and wrongly once — and the wrong one is an event with no correlation
 * identifier, or a business refusal returned as a server error.
 */

/** The tenant, actor and correlation every event carries, taken from the running request. */
export const originOfCurrentRequest = (): EventOrigin => {
  const context = currentContext();

  if (context === undefined || isSystemContext(context)) {
    // The pipeline already refuses an untenanted business operation; this is the second line,
    // so a handler invoked outside the pipeline cannot raise an untenanted event either.
    throw new Error('An identity event was raised outside a tenant context.');
  }
  return {
    tenantId: context.tenantId,
    correlationId: context.correlationId,
    actor: actorSubjectOf(context),
  };
};

export const currentTenant = (): string => currentTenantId();

/**
 * A refused business rule becomes a `rejected` failure, which the API renders as 422: the
 * request was understood and refused, rather than malformed.
 *
 * The catalogue key travels with it rather than a sentence, so the message an Arabic-speaking
 * user reads is chosen at the edge from their language instead of being fixed here in English.
 */
export const refusedBy = <TValue>(rejection: IdentityRejection): Result<TValue, HandlerFailure> =>
  rejected(rejection.messageKey);

export const notFound = <TValue>(resource: string): Result<TValue, HandlerFailure> =>
  err({ kind: 'not_found', resource });

export const conflicted = <TValue>(reason: string): Result<TValue, HandlerFailure> =>
  err({ kind: 'conflict', reason });

/**
 * Whether a membership is the caller's own: by the workforce user or the membership the request
 * resolved to, never by anything the request names (security review 02, S2-2 and P-1). An
 * administrator never attaches a job to themselves, so a job's own payslips and leave cannot be
 * reached by giving it to the person reading them.
 */
export const isCallersMembership = (membership: {
  readonly id?: string;
  readonly workforceUserId: string;
}): boolean => {
  const context = currentContext();
  if (context === undefined || isSystemContext(context)) return false;
  const userId = 'userId' in context ? context.userId : undefined;
  const membershipId = 'membershipId' in context ? context.membershipId : undefined;
  return (
    (userId !== undefined && membership.workforceUserId === userId) ||
    (membershipId !== undefined && membership.id === membershipId)
  );
};
