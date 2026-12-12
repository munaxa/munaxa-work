import type { Rule } from '../core/rules.js';

/**
 * Jordan's statutory figures as effective-dated rules. **The only place a Jordanian number lives.**
 *
 * Amounts are fils (1 JOD = 1,000 fils) as `bigint`; rates are basis points (1% = 100). Each rule
 * names the article and the source it was read in (see `sources.ts`), and its verification status
 * decides whether the engine may apply it. Read and verified on 29 November 2026.
 *
 * A law change is a new rule with a new `effectiveFrom` and an `effectiveTo` on the old one. Never
 * edit a figure in place: last year's payslips are recomputed from last year's rule.
 */

export const JOD = (dinars: number): bigint => BigInt(dinars) * 1_000n;

const READ_ON = '2026-11-29';

/** A progressive band: `rate` applies to the slice of income above the previous band's top. */
export interface Band {
  /** Inclusive top of the band in fils; absent for the open top band. */
  readonly upToMinor?: bigint;
  readonly basisPoints: bigint;
}

export interface Threshold {
  readonly aboveMinor: bigint;
  readonly basisPoints: bigint;
}

// ---------------------------------------------------------------------------------------------
// Income tax: annual liability (Income Tax Law, Article 11) and monthly withholding (Instructions)
// ---------------------------------------------------------------------------------------------

export const ANNUAL_BRACKETS: readonly Rule<readonly Band[]>[] = [
  {
    ruleId: 'JO-IT-001',
    name: 'Progressive income tax rates for natural persons (annual)',
    legalCategory: 'income_tax',
    employeeCategory:
      'All natural persons (resident and non-resident) on Jordan-source taxable income',
    description:
      '5% on the first JOD 5,000, 10% on the next 5,000, 15% on the next 5,000, 20% on the next 5,000, 25% on each dinar ' +
      'above JOD 20,000 up to JOD 1,000,000, and 30% above JOD 1,000,000. Taxable income is rounded down to the dinar.',
    formula:
      'Σ over bands of (min(taxable, band top) − band bottom) × band rate, taxable floored to whole JOD',
    effectiveFrom: '2019-01-01',
    citations: [
      { sourceId: 'JO-ITL', article: 'Article 11(أ) as amended by Law No. 38 of 2018' },
      { sourceId: 'PWC-2026', article: 'Personal income tax rates' },
      { sourceId: 'DELOITTE-2026', article: 'Rates, individuals' },
    ],
    status: 'corroborated',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: true,
    notes:
      'Law text read in a consolidated copy; the official PDF could not be fetched. The 30% band and the dinar rounding ' +
      'are in the copy; a specialist should confirm the rounding wording against the Gazette.',
    value: [
      { upToMinor: JOD(5_000), basisPoints: 500n },
      { upToMinor: JOD(10_000), basisPoints: 1_000n },
      { upToMinor: JOD(15_000), basisPoints: 1_500n },
      { upToMinor: JOD(20_000), basisPoints: 2_000n },
      { upToMinor: JOD(1_000_000), basisPoints: 2_500n },
      { basisPoints: 3_000n },
    ],
  },
];

export const MONTHLY_WITHHOLDING_BRACKETS: readonly Rule<readonly Band[]>[] = [
  {
    ruleId: 'JO-IT-002',
    name: 'Monthly salary withholding table (Instructions No. 2 of 2019, Article 3)',
    legalCategory: 'income_tax',
    employeeCategory: 'Employees paid by an employer in Jordan',
    description:
      'The employer withholds each month on the amount paid that exceeds one twelfth of the employee’s total exemptions: ' +
      '5% on the first JOD 416, 10% on the next 416, 15% on the next 416, 20% on the next 416, 25% up to JOD 83,333, ' +
      '30% above. Non-monthly amounts paid with the salary (bonus, annual allowance) are added to that month.',
    formula:
      'excess = monthly taxable pay − (annual exemptions ÷ 12); withholding = Σ bands over floor(excess to JOD)',
    effectiveFrom: '2019-01-01',
    citations: [
      { sourceId: 'JO-ISTD-WHT', article: 'Article 3(أ)' },
      { sourceId: 'EY-2019-WHT', article: 'Monthly thresholds' },
    ],
    status: 'verified',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: true,
    notes:
      'The instruction uses JOD 416 steps (416 × 12 = 4,992, not 5,000), so twelve months of withholding can differ ' +
      'slightly from the annual liability under Article 11. Since 12 Dec 2026 (owner decision, ADR-0100) the engine ' +
      'withholds by the annual brackets ÷ 12 instead, as Jordanian payroll accountants do; this table is kept as the ' +
      "instruction's reference and is no longer applied.",
    value: [
      { upToMinor: JOD(416), basisPoints: 500n },
      { upToMinor: JOD(832), basisPoints: 1_000n },
      { upToMinor: JOD(1_248), basisPoints: 1_500n },
      { upToMinor: JOD(1_664), basisPoints: 2_000n },
      { upToMinor: JOD(83_333), basisPoints: 2_500n },
      { basisPoints: 3_000n },
    ],
  },
];

export const NATIONAL_CONTRIBUTION_ANNUAL: readonly Rule<Threshold>[] = [
  {
    ruleId: 'JO-NC-001',
    name: 'National contribution for natural persons (annual)',
    legalCategory: 'national_contribution',
    employeeCategory: 'Natural persons with taxable income above JOD 200,000',
    description:
      '1% of annual taxable income above JOD 200,000, assessed and collected like income tax.',
    formula: 'max(0, taxable − 200,000) × 1%',
    effectiveFrom: '2019-01-01',
    citations: [
      { sourceId: 'JO-ITL', article: 'Article 11 (national contribution paragraph)' },
      { sourceId: 'PWC-2026', article: 'National contribution tax' },
      { sourceId: 'DELOITTE-2026', article: 'National contribution tax' },
    ],
    status: 'corroborated',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: true,
    notes:
      'Collection is suspended by law if public debt reaches its legal limit; no such suspension was found in force.',
    value: { aboveMinor: JOD(200_000), basisPoints: 100n },
  },
];

export const NATIONAL_CONTRIBUTION_MONTHLY: readonly Rule<Threshold>[] = [
  {
    ruleId: 'JO-NC-002',
    name: 'National contribution withheld from salary (monthly)',
    legalCategory: 'national_contribution',
    employeeCategory: 'Employees whose monthly taxable pay exceeds JOD 16,666',
    description:
      '1% on each dinar of the monthly taxable amount above JOD 16,666, withheld with income tax.',
    formula: 'max(0, monthly excess − 16,666) × 1%',
    effectiveFrom: '2019-01-01',
    citations: [
      { sourceId: 'JO-ISTD-WHT', article: 'Article 3(أ)' },
      { sourceId: 'EY-2019-WHT', article: 'National contribution monthly threshold' },
    ],
    status: 'verified',
    confidence: 'medium',
    requiresDocumentation: false,
    configurable: true,
    notes:
      'The instruction states the JOD 16,666 monthly threshold. Since 12 Dec 2026 (ADR-0100) the engine withholds ' +
      "one twelfth of the annual 1% above JOD 200,000 instead; kept as the instruction's reference, no longer applied.",
    value: { aboveMinor: JOD(16_666), basisPoints: 100n },
  },
];

// ---------------------------------------------------------------------------------------------
// Exemptions (Income Tax Law Articles 4 and 9; Instructions Articles 5, 7 and 9)
// ---------------------------------------------------------------------------------------------

export interface ExemptionAmounts {
  readonly personalMinor: bigint;
  readonly dependantsMinor: bigint;
  /** Documented medical, education, rent, housing-loan interest or Murabaha costs. 0 = not available. */
  readonly additionalTaxpayerMinor: bigint;
  readonly additionalSpouseMinor: bigint;
  readonly additionalPerChildMinor: bigint;
  readonly additionalMaxChildren: number;
  readonly disabilityPerPersonMinor: bigint;
  /** Cap on the Article 9 exemptions of the taxpayer and dependants together. */
  readonly article9CapMinor: bigint;
}

const exemptionCitations = [
  {
    sourceId: 'JO-ITL',
    article: 'Article 9 (as amended by Law No. 38 of 2018); Article 4 (disability)',
  },
  { sourceId: 'JO-ISTD-WHT', article: 'Articles 5, 7(ض) and 9' },
  { sourceId: 'DELOITTE-2026', article: 'Deductions and allowances' },
] as const;

export const EXEMPTIONS: readonly Rule<ExemptionAmounts>[] = [
  {
    ruleId: 'JO-IT-010-2019',
    name: 'Exemptions for resident natural persons, tax year 2019',
    legalCategory: 'income_tax',
    employeeCategory: 'Resident natural persons',
    description:
      'Personal JOD 10,000; dependants JOD 10,000 however many; JOD 1,000 per child (up to 3) for documented costs; ' +
      'JOD 2,000 per person with a permanent disability. The taxpayer and spouse JOD 1,000 additional exemptions start in 2020.',
    formula: 'see exemption calculation',
    effectiveFrom: '2019-01-01',
    effectiveTo: '2019-12-31',
    citations: exemptionCitations,
    status: 'corroborated',
    confidence: 'medium',
    requiresDocumentation: true,
    configurable: true,
    notes: 'Historical tax year; kept so 2019 payrolls can be recomputed.',
    value: {
      personalMinor: JOD(10_000),
      dependantsMinor: JOD(10_000),
      additionalTaxpayerMinor: 0n,
      additionalSpouseMinor: 0n,
      additionalPerChildMinor: JOD(1_000),
      additionalMaxChildren: 3,
      disabilityPerPersonMinor: JOD(2_000),
      article9CapMinor: JOD(23_000),
    },
  },
  {
    ruleId: 'JO-IT-010',
    name: 'Exemptions for resident natural persons, tax year 2020 onward',
    legalCategory: 'income_tax',
    employeeCategory: 'Resident natural persons',
    description:
      'Personal JOD 9,000; dependants JOD 9,000 however many (needs the family-status certificate); additional exemption ' +
      'for documented medical, education, rent, housing-loan interest or Murabaha costs of up to JOD 1,000 for the taxpayer, ' +
      'JOD 1,000 for the spouse and JOD 1,000 per child up to 3 children; JOD 2,000 per person with a permanent disability ' +
      '(Higher Council certificate). Article 9 exemptions of the taxpayer and dependants may not exceed JOD 23,000.',
    formula: 'see exemption calculation',
    effectiveFrom: '2020-01-01',
    citations: exemptionCitations,
    status: 'corroborated',
    confidence: 'high',
    requiresDocumentation: true,
    configurable: true,
    notes:
      'Amounts agree across the law copy, the official instructions, Deloitte 2026 and the 2019 press reports. Deloitte ' +
      'describes "family exemptions" as JOD 18,000, which is personal plus dependants, not an extra 18,000.',
    value: {
      personalMinor: JOD(9_000),
      dependantsMinor: JOD(9_000),
      additionalTaxpayerMinor: JOD(1_000),
      additionalSpouseMinor: JOD(1_000),
      additionalPerChildMinor: JOD(1_000),
      additionalMaxChildren: 3,
      disabilityPerPersonMinor: JOD(2_000),
      article9CapMinor: JOD(23_000),
    },
  },
];

// ---------------------------------------------------------------------------------------------
// End-of-service pay (Income Tax Law Article 4(a)(13); Instructions No. 2 of 2019 Article 4)
// ---------------------------------------------------------------------------------------------

export interface EndOfServiceTax {
  /** Pay for service up to and including this day is fully exempt. */
  readonly fullyExemptThrough: string;
  /** Pay for service after the first date up to and including this day is half exempt. */
  readonly halfExemptThrough: string;
  /** Of the pay for service after `halfExemptThrough`, this much is exempt. */
  readonly laterExemptMinor: bigint;
  /** Rate on what is left. */
  readonly basisPoints: bigint;
}

export const END_OF_SERVICE_TAX: readonly Rule<EndOfServiceTax>[] = [
  {
    ruleId: 'JO-IT-030-2019',
    name: 'Tax on end-of-service pay',
    legalCategory: 'income_tax',
    employeeCategory: 'Employees paid an end-of-service gratuity',
    description:
      'Exempt for service to 31/12/2009; 50% exempt for service from 1/1/2010 to 31/12/2014; the first JOD 15,000 exempt ' +
      'for service from 1/1/2015; the rest withheld at 9%, outside the monthly table.',
    formula:
      'share per period = pay × service days in period ÷ all service days; tax = 9% × (50% of 2010-2014 share + max(0, ' +
      'share from 2015 − 15,000))',
    effectiveFrom: '2019-01-01',
    citations: [
      { sourceId: 'JO-ITL', article: 'Article 4(a)(13) as amended by Law No. 38 of 2018' },
      { sourceId: 'JO-ISTD-WHT', article: 'Article 4' },
    ],
    status: 'verified',
    confidence: 'medium',
    requiresDocumentation: false,
    configurable: false,
    notes:
      'Read in two copies of the law (jordan-lawyer.com and sarhint), which agree on the periods, the 15,000 and the 9%. ' +
      'Neither says how one amount is split between the periods: Munaxa splits it by days of service and puts a review ' +
      'warning on the line. The 1% national contribution above JOD 200,000 is not worked out here; above that the line ' +
      'warns too.',
    value: {
      fullyExemptThrough: '2009-12-31',
      halfExemptThrough: '2014-12-31',
      laterExemptMinor: JOD(15_000),
      basisPoints: 900n,
    },
  },
];

export const RULES_READ_ON = READ_ON;
