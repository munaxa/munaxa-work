import type { ClaimTypeView, ClaimView } from '@work/leave';

export type { ClaimTypeView, ClaimView };

/**
 * Who decides a claim (ADR-0087): the direct manager and the HR officer, in the order HR sets. The
 * company doctor has no step on overtime or a fuel receipt.
 */
export const CLAIM_STEPS = ['line_manager', 'hr'] as const;
export const CLAIM_STEP_FIELDS = ['claimStep1', 'claimStep2'] as const;

const isClaimStep = (value: unknown): value is (typeof CLAIM_STEPS)[number] =>
  typeof value === 'string' && (CLAIM_STEPS as readonly string[]).includes(value);

export const claimStepsFrom = (form: FormData): readonly string[] =>
  CLAIM_STEP_FIELDS.map((field) => form.get(field)).filter(isClaimStep);

/** "17:00 to 19:30" for overtime, "12.500 JOD" for an expense. */
export const claimedText = (claim: ClaimView, to: string): string => {
  // A day of work from home has nothing to count but its date (owner, 8 Dec 2026).
  if (claim.kind === 'remote_work') return '';
  return claim.kind === 'overtime'
    ? `${claim.startTime ?? ''}${to}${claim.endTime ?? ''}`
    : `${claim.amount ?? ''} ${claim.currency ?? ''}`.trim();
};
