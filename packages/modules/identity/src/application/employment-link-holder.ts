import type { HandlerFailure, Result } from '@work/kernel';

import { conflicted } from './identity-context.js';

/**
 * The partial unique index that keeps one live holder per job in a tenant (security review 02,
 * Addendum 2, L-2; migration `20261130170000_employment_link_one_holder`). Linking a job and adding
 * an employee login both read the holders first, but two requests at once both read "nobody",
 * and a holder whose membership is suspended or ended is not in that read at all: the index is
 * what refuses the second insert.
 */
export const ONE_HOLDER_INDEX = 'employment_link_one_holder_key';

/** Whether an error is that index refusing a second live link for one job. */
export const isAnotherHolder = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { readonly code?: unknown }).code === '23505' &&
  (error as { readonly constraint?: unknown }).constraint === ONE_HOLDER_INDEX;

/**
 * Runs a whole unit of work and answers the index's refusal as `reason`, **outside** it
 * (Addendum 3, L-A). The violation is left to propagate out of the transaction, so the unit of
 * work rolls back everything the handler wrote before the insert (a demoted primary, an admitted
 * membership) and dispatches none of the events it collected. Catching it inside would leave
 * PostgreSQL's transaction aborted and hand the unit of work a normal result to "commit".
 */
export const refusingAnotherHolder = async <TValue>(
  reason: string,
  work: () => Promise<Result<TValue, HandlerFailure>>,
): Promise<Result<TValue, HandlerFailure>> => {
  try {
    return await work();
  } catch (error: unknown) {
    if (isAnotherHolder(error)) return conflicted<TValue>(reason);
    throw error;
  }
};
