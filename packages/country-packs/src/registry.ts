import { UnverifiedCountryPackError, verificationGaps, type CountryPack } from './country-pack.js';
import { jordanPack } from './jordan.js';

/**
 * The packs this build knows about, and the payroll rules they contribute (H-6).
 *
 * Registration refuses a pack that claims `verified` without sources, golden cases and a
 * specialist's sign-off. A `scaffold` pack is registered so it can be listed and commissioned, and
 * contributes nothing to a calculation: `statutoryRulesFor` answers `undefined` for it exactly as
 * it does for a country with no pack.
 */
export class CountryPackRegistry {
  readonly #packs = new Map<string, CountryPack>();

  public constructor(packs: readonly CountryPack[]) {
    for (const pack of packs) {
      if (pack.status === 'verified') {
        const gaps = verificationGaps(pack);
        if (gaps.length > 0) throw new UnverifiedCountryPackError(pack, gaps);
      }
      this.#packs.set(pack.countryCode, pack);
    }
  }

  public packFor(countryCode: string): CountryPack | undefined {
    return this.#packs.get(countryCode.toUpperCase());
  }

  /** Only a verified pack takes part in a payroll run. None is verified today. */
  public appliesTo(countryCode: string): boolean {
    return this.packFor(countryCode)?.status === 'verified';
  }

  public list(): readonly CountryPack[] {
    return [...this.#packs.values()];
  }
}

export const countryPacks = new CountryPackRegistry([jordanPack]);
