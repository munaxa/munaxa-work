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
  rejected(`announcements.rejection.${reason}`);

/** Nothing found, for another tenant's announcement as much as for one that never existed. */
export const notFound = <TValue>(): Result<TValue, HandlerFailure> =>
  err({ kind: 'not_found', resource: 'announcement' });

export const conflicted = <TValue>(reason: string): Result<TValue, HandlerFailure> =>
  err({ kind: 'conflict', reason });

/** Who is acting: the authenticated actor of the request, never anything a caller sends. */
export const currentActor = (): string => {
  const context = currentContext();
  if (context === undefined || isSystemContext(context) || !('actor' in context)) {
    throw new Error('Announcements was used outside a tenant context.');
  }
  return context.actor;
};

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
