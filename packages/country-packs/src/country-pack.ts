/**
 * The shape of a country pack, and the rule that keeps an unverified one out of a payroll (H-6).
 *
 * A pack holds a jurisdiction's statutory payroll content: social insurance, income tax, end of
 * service, and the like. **This repository holds the shape only.** Every rate, threshold, bracket
 * and formula must come from a primary legal source, checked by a qualified payroll specialist
 * for that country, with golden cases the specialist calculated by hand. Engaging that specialist
 * is an owner decision; until it is made and the work is done, every pack here is `scaffold`, and
 * a scaffold contributes **nothing** to a payroll run.
 *
 * That is the same position Payroll already takes (ADR-0067): a payroll with no statutory lines is
 * a correct generic payroll, while a payroll with a plausible-looking guess at somebody's tax law
 * is a wrong one that looks right.
 */

export type CountryPackStatus = 'scaffold' | 'verified';

/** A statutory area the pack must cover before it can be verified. Text only; no figures. */
export interface StatutoryArea {
  readonly code: string;
  readonly title: string;
  /** What the specialist must establish, stated as a question. */
  readonly openQuestion: string;
}

/** A primary source: a law, a regulation or an official instruction, with where to read it. */
export interface StatutorySource {
  readonly code: string;
  readonly title: string;
  readonly issuer: string;
  readonly reference: string;
  readonly effectiveFrom: string;
}

/** A hand-calculated case from the specialist, which the implementation must reproduce exactly. */
export interface GoldenCase {
  readonly code: string;
  readonly description: string;
  readonly preparedBy: string;
}

export interface CountryPack {
  readonly countryCode: string;
  readonly packId: string;
  readonly version: string;
  readonly status: CountryPackStatus;
  readonly currencyCode: string;
  readonly currencyExponent: number;
  readonly areas: readonly StatutoryArea[];
  readonly sources: readonly StatutorySource[];
  readonly goldenCases: readonly GoldenCase[];
  /** Who signed the pack off, and when. Required for `verified`. */
  readonly signOff?: { readonly by: string; readonly on: string };
}

/**
 * Why a pack may not be treated as verified, or nothing when it may.
 *
 * A pack claiming `verified` must cite a source for its content, carry at least one golden case
 * per statutory area, and name who signed it off. Checked wherever a pack is registered, so a pack
 * cannot be switched on by editing one word.
 */
export const verificationGaps = (pack: CountryPack): readonly string[] => {
  const gaps: string[] = [];

  if (pack.sources.length === 0) gaps.push('no primary legal source is cited');
  if (pack.signOff === undefined) gaps.push('no payroll specialist has signed the pack off');
  for (const area of pack.areas) {
    if (!pack.goldenCases.some((golden) => golden.code.startsWith(`${area.code}.`))) {
      gaps.push(`no golden case for ${area.code}`);
    }
  }
  return gaps;
};

/** Thrown when a pack that is not verifiable claims to be verified. */
export class UnverifiedCountryPackError extends Error {
  public constructor(pack: CountryPack, gaps: readonly string[]) {
    super(`Country pack ${pack.packId}@${pack.version} claims verified but: ${gaps.join('; ')}.`);
    this.name = 'UnverifiedCountryPackError';
  }
}
