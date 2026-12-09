import { success, type HandlerFailure, type Result, type Transaction } from '@work/kernel';

import {
  checkedCompanyNumber,
  employmentNumberFrom,
  seriesKeyFor,
} from '../domain/employment-number.js';

import { conflicted, refusedBy } from './employment-context.js';
import type { EmploymentDependencies } from './employment-dependencies.js';

/**
 * The employment number: the one HR typed, when it is well formed and nobody here holds it (ended
 * employments keep theirs, so a number is never reused), or the next generated one.
 */
export const numberFor = async (
  dependencies: EmploymentDependencies,
  transaction: Transaction,
  command: { readonly employmentNumber?: string; readonly startDate: string },
): Promise<Result<string, HandlerFailure>> => {
  const typed = command.employmentNumber?.trim();
  if (typed === undefined || typed === '') {
    const seriesKey = seriesKeyFor(command.startDate);
    const next = await dependencies.stores.numbers.allocate(transaction, seriesKey);
    return success(employmentNumberFrom(seriesKey, next));
  }
  const checked = checkedCompanyNumber(typed);
  if (!checked.ok) return refusedBy(checked.error);
  const holder = await dependencies.stores.employments.byNumber(transaction, checked.value);
  return holder === undefined ? success(checked.value) : conflicted('employment_number_taken');
};
