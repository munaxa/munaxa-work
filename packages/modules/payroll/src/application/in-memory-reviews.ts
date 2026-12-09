import { reviewCodesOf, type ReviewItem, type ReviewStore } from './review-items.js';
import type { Tables } from './in-memory-tables.js';

/** The in-memory twin of `review-items.query.ts`. */
export const inMemoryReviews = (tables: Tables): ReviewStore => ({
  itemsForRun: (_transaction, payrollRunId) => Promise.resolve(itemsOf(tables, payrollRunId)),
});

const itemsOf = (tables: Tables, payrollRunId: string): readonly ReviewItem[] => {
  const codes = new Map<string, Set<string>>();
  for (const held of [...tables.earnings, ...tables.deductions]) {
    if (held.runId !== payrollRunId) continue;
    for (const code of reviewCodesOf(held.line.detail)) {
      const seen = codes.get(held.resultId) ?? new Set<string>();
      seen.add(code);
      codes.set(held.resultId, seen);
    }
  }
  return [...codes.entries()]
    .flatMap(([payrollResultId, found]) => {
      const result = tables.results.get(payrollResultId);
      return result === undefined
        ? []
        : [{ payrollResultId, employmentId: result.employmentId, codes: [...found].sort() }];
    })
    .sort((a, b) => a.employmentId.localeCompare(b.employmentId));
};
