import { accept, type LeaveResult } from './leave-rejection.js';
import { checkedLimits, type LimitSettings } from './leave-policy-settings.js';

/** Every limit a policy carries, so a revision starts from all of them. */
const LIMIT_FIELDS = [
  'minimumServiceMonths',
  'availableDuringProbation',
  'maximumConsecutiveMinutes',
  'maximumPerRequestMinutes',
  'maximumPerYearMinutes',
  'minimumNoticeDays',
  'maximumBackdateDays',
  'hourlyPermitted',
  'hourlyMinimumMinutes',
  'hourlyMaximumPerDayMinutes',
  'hourlyMaximumPerMonthMinutes',
  'halfDayPermitted',
  'durationBasis',
  'negativeBalanceLimitMinutes',
  'attachmentRequiredBeyondMinutes',
] as const satisfies readonly (keyof LimitSettings)[];

/** The limits HR may change on a published rule: each is checked only when a request is made. */
export const REVISABLE_LIMITS = [
  'maximumPerRequestMinutes',
  'maximumPerYearMinutes',
  'maximumConsecutiveMinutes',
  'minimumNoticeDays',
  'maximumBackdateDays',
  'attachmentRequiredBeyondMinutes',
] as const;
export type RevisableLimit = (typeof REVISABLE_LIMITS)[number];
export type LimitRevision = Partial<Record<RevisableLimit, number | null>>;

/**
 * The limits after a revision: every current limit, with the revisable ones changed as asked
 * (`null` removes a cap), checked again as a whole. Fields outside REVISABLE_LIMITS are ignored.
 */
export const revisedLimits = <S extends object>(
  state: S,
  change: LimitRevision,
): LeaveResult<S> => {
  const current = state as Record<string, unknown>;
  const merged: Record<string, unknown> = {};
  for (const field of LIMIT_FIELDS) {
    const value = current[field];
    if (value !== undefined) merged[field] = value;
  }
  for (const [field, value] of Object.entries(change)) {
    if (!REVISABLE_LIMITS.includes(field as RevisableLimit)) continue;
    if (value === null) delete merged[field];
    else if (value !== undefined) merged[field] = value;
  }

  const checked = checkedLimits(merged);
  if (!checked.ok) return checked;

  const kept: Record<string, unknown> = { ...current };
  for (const field of REVISABLE_LIMITS) delete kept[field];
  return accept({ ...kept, ...checked.value } as unknown as S);
};
