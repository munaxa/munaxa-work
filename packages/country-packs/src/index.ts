/**
 * Statutory content by country: the pack shape, the verification rule, and the scaffolds.
 *
 * **No statutory figure lives in this package.** Jordan is a scaffold that lists what a payroll
 * specialist must settle; it contributes nothing to a payroll run until a specialist has supplied
 * sources, golden cases and a sign-off (see `country-pack.ts`). Commissioning that work is an
 * owner decision.
 */
export {
  UnverifiedCountryPackError,
  verificationGaps,
  type CountryPack,
  type CountryPackStatus,
  type GoldenCase,
  type StatutoryArea,
  type StatutorySource,
} from './country-pack.js';
export { jordanPack } from './jordan.js';
export { CountryPackRegistry, countryPacks } from './registry.js';
