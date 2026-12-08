/**
 * The vocabulary every country pack is written in: sources, effective-dated rules, verification.
 *
 * A statutory figure in this package is never a bare constant. It is a **rule**: a value with the
 * dates it is in force, the article it comes from, the source that article was read in, and how
 * well that reading is verified. The engine asks for "the rule in force on this date", so a law
 * change is a new row with a new `effectiveFrom`, not an edit to code that also computes last
 * year's payslips.
 *
 * Verification is a property of each rule, and the engine refuses to apply a rule that is not
 * applicable (see `isApplicable`). An unverified rule is still written down, because "we looked and
 * could not confirm it" is a fact a payroll administrator needs, but it never produces a deduction.
 */

/**
 * How well a rule has been confirmed.
 *
 * - `verified`: the wording was read in an official publication (the authority's own site or
 *   document, or the Official Gazette) and agrees with every other source read.
 * - `corroborated`: the wording was read in a faithful copy of the legal text on a non-government
 *   host, or announced by the authority through the press, **and** at least one independent
 *   professional source states the same figure for the same period.
 * - `unverified`: the figure or condition could not be confirmed. Never applied.
 * - `historical`: confirmed, but no longer in force for any date the engine supports. Never applied
 *   to a current period; kept so a past figure (for example a 5.5% rate seen on an old payslip)
 *   can be explained.
 */
export type VerificationStatus = 'verified' | 'corroborated' | 'unverified' | 'historical';

export type Confidence = 'high' | 'medium' | 'low';

/** The two statuses the engine will apply. Everything else produces a warning, never a figure. */
export const APPLICABLE_STATUSES: readonly VerificationStatus[] = ['verified', 'corroborated'];

export const isApplicable = (status: VerificationStatus): boolean =>
  APPLICABLE_STATUSES.includes(status);

export type SourceKind = 'official' | 'legal_text_copy' | 'authority_press' | 'professional';

/** One document that was actually read. Nothing is cited that was not opened. */
export interface LegalSource {
  readonly sourceId: string;
  readonly title: string;
  readonly titleAr?: string;
  readonly authority: string;
  readonly kind: SourceKind;
  readonly url: string;
  /** The date on the document, where it shows one. */
  readonly documentDate?: string;
  /** When the source was read for this pack. */
  readonly readOn: string;
  readonly notes: string;
}

export interface SourceCitation {
  readonly sourceId: string;
  /** Article, paragraph or page, as the source numbers it. */
  readonly article: string;
}

/** Everything the rules matrix records about a rule, apart from its value. */
export interface RuleMetadata {
  readonly ruleId: string;
  readonly name: string;
  readonly legalCategory: 'income_tax' | 'national_contribution' | 'social_security' | 'labour_law';
  /** Who the rule applies to, in words a payroll administrator uses. */
  readonly employeeCategory: string;
  readonly description: string;
  readonly formula: string;
  /** Inclusive ISO date. */
  readonly effectiveFrom: string;
  /** Inclusive ISO date; absent while in force. */
  readonly effectiveTo?: string;
  readonly citations: readonly SourceCitation[];
  readonly status: VerificationStatus;
  readonly confidence: Confidence;
  readonly requiresDocumentation: boolean;
  readonly configurable: boolean;
  readonly notes: string;
  /**
   * A stand-in used only until the authority publishes the real figure (for example next year's
   * Social Security ceiling). It is applied, and every line it touches carries a review warning.
   */
  readonly provisional?: boolean;
}

export interface Rule<TValue> extends RuleMetadata {
  readonly value: TValue;
}

/**
 * The rule in force on `date` (an ISO date), or nothing.
 *
 * Rules for one subject must not overlap; `assertNoOverlap` is run over every rule set by the tests,
 * so two rows claiming the same day is a failing test rather than a silent first-match.
 */
export const ruleInForce = <TValue>(
  rules: readonly Rule<TValue>[],
  date: string,
): Rule<TValue> | undefined =>
  rules.find(
    (rule) =>
      rule.effectiveFrom <= date && (rule.effectiveTo === undefined || date <= rule.effectiveTo),
  );

/** Overlapping effective ranges in one rule set, as `ruleId` pairs. Empty when the set is sound. */
export const overlaps = (rules: readonly RuleMetadata[]): readonly [string, string][] => {
  const found: [string, string][] = [];
  const sorted = [...rules].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));

  sorted.forEach((rule, index) => {
    const next = sorted[index + 1];
    if (next === undefined) return;
    if (rule.effectiveTo === undefined || rule.effectiveTo >= next.effectiveFrom) {
      found.push([rule.ruleId, next.ruleId]);
    }
  });
  return found;
};
