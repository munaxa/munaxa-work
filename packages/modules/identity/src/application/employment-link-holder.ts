import type { Transaction } from '@work/kernel';

import type { EmploymentLinkState } from '../domain/employment-link.js';

import type { IdentityDependencies } from './identity-dependencies.js';

/**
 * The partial unique index that keeps one live holder per job in a tenant (security review 02,
 * Addendum 2, L-2; migration `20261130170000_employment_link_one_holder`). Linking a job and adding
 * an employee login both read the holders first, but two requests at once both read "nobody":
 * the index is what refuses the second insert.
 */
export const ONE_HOLDER_INDEX = 'employment_link_one_holder_key';

/** Whether an error is that index refusing a second live link for one job. */
export const isAnotherHolder = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { readonly code?: unknown }).code === '23505' &&
  (error as { readonly constraint?: unknown }).constraint === ONE_HOLDER_INDEX;

/**
 * Inserts a new live link; false when the job turned out to have another holder after all. The
 * transaction is then aborted, so the caller returns its refusal and the unit of work rolls back.
 */
export const insertHeldLink = async (
  dependencies: IdentityDependencies,
  transaction: Transaction,
  link: EmploymentLinkState,
): Promise<boolean> => {
  try {
    await dependencies.stores.employmentLinks.insert(transaction, link);
    return true;
  } catch (error: unknown) {
    if (isAnotherHolder(error)) return false;
    throw error;
  }
};
