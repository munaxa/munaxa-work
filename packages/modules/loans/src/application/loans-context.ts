import {
  currentContext,
  err,
  isSystemContext,
  rejected,
  type HandlerFailure,
  type Result,
} from '@work/kernel';

/** A refused business rule: rendered as 422 with the catalogue key, in the reader's language. */
export const refusedBy = <TValue>(reason: string): Result<TValue, HandlerFailure> =>
  rejected(`loans.rejection.${reason}`);

/** Nothing found, for another tenant's loan as much as for one that never existed. */
export const notFound = <TValue>(): Result<TValue, HandlerFailure> =>
  err({ kind: 'not_found', resource: 'loan' });

export const conflicted = <TValue>(reason: string): Result<TValue, HandlerFailure> =>
  err({ kind: 'conflict', reason });

/** Who is acting: the authenticated actor of the request, never anything a caller sends. */
export const currentActor = (): string => {
  const context = currentContext();
  if (context === undefined || isSystemContext(context) || !('actor' in context)) {
    throw new Error('Loans was used outside a tenant context.');
  }
  return context.actor;
};
