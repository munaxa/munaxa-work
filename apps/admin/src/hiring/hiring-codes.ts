/**
 * The codes the hiring forms send. Recruitment stores codes and never interprets them (they are the
 * customer's), so the forms offer a short fixed list with words in both languages, and anything
 * else sent is replaced by the first, so a form can never post a code outside the list.
 */

export const REQUISITION_REASONS = ['new-role', 'replacement', 'growth', 'temporary'] as const;
export const CANDIDATE_SOURCES = [
  'referral',
  'website',
  'job-board',
  'agency',
  'walk-in',
  'internal',
] as const;
export const CLOSE_REASONS = ['not-suitable', 'position-filled', 'no-show', 'other'] as const;
export const EMPLOYMENT_TYPES = ['full-time', 'part-time', 'temporary', 'contract'] as const;
export const MOVABLE = [
  'received',
  'screening',
  'shortlisted',
  'interviewing',
  'evaluated',
] as const;

/** The value when it is one of the list, otherwise the fallback. */
export const codeOf = (value: string, allowed: readonly string[], fallback: string): string =>
  allowed.includes(value) ? value : fallback;
