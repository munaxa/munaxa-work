import type { Rule } from '../core/rules.js';

import { JOD } from './income-tax-rules.js';
import { OUTSIDE_SSC_OTHER_SCHEME } from './ssc-outside-rule.js';

/**
 * Jordan's Social Security figures as effective-dated rules (Social Security Law No. 1 of 2014 and
 * the Coverage Bylaw of 2015). See `income-tax-rules.ts` for the conventions.
 */

// ---------------------------------------------------------------------------------------------
// Social Security (Social Security Law No. 1 of 2014; Coverage Bylaw of 2015)
// ---------------------------------------------------------------------------------------------

export type { SscBranchRates, SscCategory, SscScheme } from './ssc-scheme.js';
import type { SscBranchRates, SscScheme } from './ssc-scheme.js';

const NO_RATES: SscBranchRates = {
  employeeOldAgeDisabilityDeath: 0n,
  employeeUnemployment: 0n,
  employerOldAgeDisabilityDeath: 0n,
  employerWorkInjury: 0n,
  employerMaternity: 0n,
  employerUnemployment: 0n,
};

export const SSC_SCHEMES: readonly Rule<SscScheme>[] = [
  {
    ruleId: 'JO-SSC-001',
    name: 'Ordinary contributions, private sector',
    legalCategory: 'social_security',
    employeeCategory: 'Insured workers of private-sector firms (any nationality, age 16+)',
    description:
      'Employee 7.5% = old age, disability and death 6.5% + unemployment 1%. Employer 14.25% = old age, disability and ' +
      'death 11% + work injury 2% + maternity 0.75% + unemployment 0.5%. Total 21.75%. The employer share is a cost of ' +
      'the employer and is never deducted from the employee.',
    formula: 'employee = contribution wage × 7.5%; employer = contribution wage × 14.25%',
    effectiveFrom: '2018-01-01',
    citations: [
      { sourceId: 'JO-SSL', article: 'Articles 24(A), 42(1), 48(A)-(B), 59(A)(1)-(2)' },
      { sourceId: 'ALWAKEEL-SSC-2022', article: 'Rates by branch' },
      { sourceId: 'DELOITTE-2026', article: 'Social security contributions' },
    ],
    status: 'verified',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: true,
    notes:
      'Article 59 stepped the old-age rates up each January "as of 1 January 2014" to 6.5% (employee) and 11% (employer); ' +
      'both are reached by 1 January 2018 on either reading of the start year, so this rule starts then. Article 33 lets ' +
      'the Board raise the work-injury rate to 4% for a firm; that firm-specific rate is not modelled.',
    value: {
      category: 'private_sector',
      contributes: true,
      ceiling: 'general',
      rates: {
        employeeOldAgeDisabilityDeath: 650n,
        employeeUnemployment: 100n,
        employerOldAgeDisabilityDeath: 1_100n,
        employerWorkInjury: 200n,
        employerMaternity: 75n,
        employerUnemployment: 50n,
      },
    },
  },
  {
    ruleId: 'JO-SSC-002',
    name: 'Contributions, public sector (civil) insured with SSC',
    legalCategory: 'social_security',
    employeeCategory:
      'Employees of ministries, government departments and official or public institutions insured with SSC',
    description:
      'Employee 6.5% (old age, disability and death). Employer 13% = 11% old age, disability and death + 2% work injury. ' +
      'Maternity and unemployment insurance do not apply to government and public-institution employees unless the ' +
      'Council of Ministers decides otherwise. Total 19.5%.',
    formula: 'employee = contribution wage × 6.5%; employer = contribution wage × 13%',
    effectiveFrom: '2018-01-01',
    citations: [
      { sourceId: 'JO-SSL', article: 'Article 71 (public sector rates), Articles 43(B) and 49(B)' },
    ],
    status: 'verified',
    confidence: 'medium',
    requiresDocumentation: true,
    configurable: true,
    notes:
      'Matches the 19.5% public-sector total reported by the press. A Council of Ministers resolution extending maternity ' +
      'or unemployment insurance to a public body would change this; none was found.',
    value: {
      category: 'public_sector_civil',
      contributes: true,
      ceiling: 'general',
      rates: {
        employeeOldAgeDisabilityDeath: 650n,
        employeeUnemployment: 0n,
        employerOldAgeDisabilityDeath: 1_100n,
        employerWorkInjury: 200n,
        employerMaternity: 0n,
        employerUnemployment: 0n,
      },
    },
  },
  {
    ruleId: 'JO-SSC-003',
    name: 'Contributions, Armed Forces and security services',
    legalCategory: 'social_security',
    employeeCategory: 'Insured military service persons',
    description:
      'Employee 6.5%. The corps pays 18.5% for old age, disability and death, rising 1% each January from 2020 to 20.5%, ' +
      'plus 2% work injury. Wage ceiling JOD 5,000 linked to inflation.',
    formula: 'not applied',
    effectiveFrom: '2018-01-01',
    citations: [{ sourceId: 'JO-SSL', article: 'Articles 71 and 72(H)(2)' }],
    status: 'unverified',
    confidence: 'low',
    requiresDocumentation: true,
    configurable: true,
    notes:
      'Not applied: the step schedule’s base year, the current indexed ceiling and whether maternity and unemployment ' +
      'exclusions reach military persons could not be confirmed. Munaxa Work does not serve the Armed Forces; payroll ' +
      'for this category is refused with a warning.',
    value: {
      category: 'military_security',
      contributes: true,
      ceiling: 'military',
      rates: {
        employeeOldAgeDisabilityDeath: 650n,
        employeeUnemployment: 0n,
        employerOldAgeDisabilityDeath: 2_050n,
        employerWorkInjury: 200n,
        employerMaternity: 0n,
        employerUnemployment: 0n,
      },
    },
  },
  {
    ruleId: 'JO-SSC-004',
    name: 'Persons paying contributions under the Civil or Military Retirement Laws',
    legalCategory: 'social_security',
    employeeCategory: 'Persons subject to the civil or military retirement pension laws',
    description: 'Excluded from the Social Security Law; no SSC contribution is deducted or paid.',
    formula: 'employee = 0; employer = 0',
    effectiveFrom: '2018-01-01',
    citations: [{ sourceId: 'JO-SSL', article: 'Article 4(A)(2) and 4(B)(1)' }],
    status: 'verified',
    confidence: 'high',
    requiresDocumentation: true,
    configurable: false,
    notes: 'Their pension contributions under the retirement laws are outside this pack.',
    value: {
      category: 'retirement_law_member',
      contributes: false,
      ceiling: 'general',
      rates: NO_RATES,
    },
  },
  {
    ruleId: 'JO-SSC-005',
    name: 'Old-age exclusion for workers up to 28 in small new firms',
    legalCategory: 'social_security',
    employeeCategory:
      'Workers aged up to 28 in firms of at most 25 workers registered after the amending law, for up to 5 years',
    description:
      'The Corporation may exclude such workers from old-age insurance only; the firm still pays 1% for disability and death.',
    formula: 'not applied',
    effectiveFrom: '2018-01-01',
    citations: [{ sourceId: 'JO-SSL', article: 'Article 5(D)' }],
    status: 'unverified',
    confidence: 'low',
    requiresDocumentation: true,
    configurable: true,
    notes:
      'Not applied: the employee and employer rates under the exclusion, and whether the 2019 (Law No. 24) and 2023 ' +
      '(Law No. 11) amendments changed it, could not be read. A payroll for this category is refused with a warning.',
    value: {
      category: 'small_new_firm_under_28',
      contributes: true,
      ceiling: 'general',
      rates: NO_RATES,
    },
  },
  OUTSIDE_SSC_OTHER_SCHEME,
];

export const SSC_HAZARDOUS_SURCHARGE: readonly Rule<bigint>[] = [
  {
    ruleId: 'JO-SSC-010',
    name: 'Employer surcharge for hazardous occupations',
    legalCategory: 'social_security',
    employeeCategory: 'Insured workers in occupations classified hazardous',
    description:
      'The employer pays an extra 1% of the insured’s wage on top of its other contributions.',
    formula: 'employer extra = contribution wage × 1%',
    effectiveFrom: '2018-01-01',
    citations: [
      { sourceId: 'JO-SSL', article: 'Article 64 (early retirement, hazardous professions)' },
    ],
    status: 'verified',
    confidence: 'medium',
    requiresDocumentation: true,
    configurable: true,
    notes: 'Employer cost only; never deducted from the employee.',
    value: 100n,
  },
];

export const SSC_CEILINGS: readonly Rule<bigint>[] = [
  {
    ruleId: 'JO-SSC-020-2025',
    name: 'Maximum monthly wage subject to contributions, 2025',
    legalCategory: 'social_security',
    employeeCategory: 'Insured persons under the general ceiling',
    description: 'JOD 3,668 per month for 2025.',
    formula: 'contribution wage = min(wage, 3,668)',
    effectiveFrom: '2025-01-01',
    effectiveTo: '2025-12-31',
    citations: [
      {
        sourceId: 'JO-SSL',
        article: 'Article 20(A)-(B) (JOD 3,000 base, adjusted for inflation each January)',
      },
      { sourceId: 'JO-SSC-CEILING-2026', article: 'Previous year figure' },
      { sourceId: 'DELOITTE-2026', article: 'Social security maximum' },
    ],
    status: 'corroborated',
    confidence: 'high',
    requiresDocumentation: false,
    configurable: true,
    notes:
      'Article 20(B) sets the adjustment in January, so the annual figure applies from 1 January.',
    value: JOD(3_668),
  },
  {
    ruleId: 'JO-SSC-020',
    name: 'Maximum monthly wage subject to contributions, 2026',
    legalCategory: 'social_security',
    employeeCategory: 'Insured persons under the general ceiling',
    description: 'JOD 3,733 per month for 2026 (2025 figure adjusted by 1.77% inflation).',
    formula: 'contribution wage = min(wage, 3,733)',
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
    citations: [
      { sourceId: 'JO-SSL', article: 'Article 20(A)-(B)' },
      { sourceId: 'JO-SSC-CEILING-2026', article: 'SSC statement of 14 May 2026' },
    ],
    status: 'corroborated',
    confidence: 'medium',
    requiresDocumentation: false,
    configurable: true,
    notes:
      'Announced 14 May 2026 "for the current year"; applied from 1 January under Article 20(B). Confirm with SSC whether ' +
      'January to April 2026 contributions above JOD 3,668 were due retroactively. 2027 needs a new rule; until one is ' +
      'added, payrolls for 2027 get no SSC line and a warning.',
    value: JOD(3_733),
  },
  {
    ruleId: 'JO-SSC-020-2027P',
    name: 'Maximum monthly wage subject to contributions, 2027 (provisional)',
    legalCategory: 'social_security',
    employeeCategory: 'Insured persons under the general ceiling',
    description: 'Not published yet: the 2026 figure, JOD 3,733, is used until SSC announces it.',
    formula: 'contribution wage = min(wage, 3,733) until the 2027 figure is published',
    effectiveFrom: '2027-01-01',
    effectiveTo: '2027-12-31',
    citations: [
      { sourceId: 'JO-SSL', article: 'Article 20(A)-(B) (adjusted each January by inflation)' },
      { sourceId: 'JO-SSC-CEILING-2026', article: 'The 2026 figure was announced on 14 May 2026' },
    ],
    status: 'unverified',
    confidence: 'low',
    requiresDocumentation: false,
    configurable: true,
    provisional: true,
    notes:
      "Not a 2027 figure. Article 20(B) adjusts the ceiling by the previous year's inflation, which is only known in " +
      '2027, and SSC announced the 2026 figure in May. Carrying the 2026 figure keeps January payroll running; only ' +
      'people paid above JOD 3,733 are affected. Replace this rule with the published figure and correct those runs.',
    value: JOD(3_733),
  },
];

/**
 * The frozen wage of a person insured before 1/5/2010 whose wage was then above JOD 5,000: written
 * down so the engine can refuse it by name. Corrected 9 Dec 2026 (independent audit N-5): the
 * population is the bylaw's, not "before 15/10/2009".
 */
export const SSC_LEGACY_CEILING: Rule<bigint> = {
  ruleId: 'JO-SSC-021',
  name: 'Frozen wage for persons insured before 1 May 2010 with a wage above JOD 5,000',
  legalCategory: 'social_security',
  employeeCategory: 'Insured before 1/5/2010 with a wage above JOD 5,000 at that date',
  description: 'The wage above JOD 5,000 stays frozen as the contribution wage.',
  formula: 'not applied',
  effectiveFrom: '2014-03-01',
  citations: [
    { sourceId: 'JO-SSC-COVERAGE-BYLAW', article: 'Article 14(د)(2)' },
    { sourceId: 'JO-SSL', article: 'Article 20(C)' },
  ],
  status: 'unverified',
  confidence: 'low',
  requiresDocumentation: true,
  configurable: true,
  notes:
    'The frozen amount differs per person and is not recorded; payroll for such a person is refused.',
  value: JOD(5_000),
};

/**
 * Persons insured before 1/5/2010 whose wage was then JOD 5,000 or less: their ceiling is JOD 5,000,
 * not the general indexed one (independent audit 9 Dec 2026, N-5). Every line it applies to is
 * flagged for review, because whether the provision survives the 2014 and 2019 amendments to the
 * Law was not confirmed with SSC.
 */
export const SSC_PRE_2010_CEILING: Rule<bigint> = {
  ruleId: 'JO-SSC-022',
  name: 'Ceiling for persons insured before 1 May 2010 with a wage of JOD 5,000 or less',
  legalCategory: 'social_security',
  employeeCategory: 'Insured before 1/5/2010 with a wage of JOD 5,000 or less at that date',
  description: 'Contribution wage capped at JOD 5,000 instead of the general ceiling.',
  formula: 'min(wage, 5,000)',
  effectiveFrom: '2015-01-01',
  citations: [{ sourceId: 'JO-SSC-COVERAGE-BYLAW', article: 'Article 14(د)(1)' }],
  status: 'corroborated',
  confidence: 'medium',
  requiresDocumentation: true,
  configurable: false,
  notes:
    'Read in the bylaw copy; that it still applies under the amended Law was not confirmed with SSC, so each line is flagged.',
  value: JOD(5_000),
};

export const SSC_PROCEDURE_RULES = [
  {
    ruleId: 'JO-SSC-011',
    name: 'Car use for work counts as the peers transport allowance',
    citation: 'Coverage Bylaw 2015, Article 11(ب)',
    status: 'corroborated',
    text:
      'A worker paid to use a car for work has added to the contribution wage the cash transport allowance paid to ' +
      'peers of the same grade who do not use a car; where there are no peers SSC may set it at no more than 5% of the ' +
      'contribution wage excluding the car allowance. Recorded per person on the payroll profile (9 Dec 2026).',
  },
  {
    ruleId: 'JO-SSC-023',
    name: 'Contribution wage not below the minimum wage',
    citation: 'Coverage Bylaw 2015, Article 14(ج)(1)',
    status: 'corroborated',
    text: 'The wage subject to contributions may not be less than the minimum wage under the Labour Law (9 Dec 2026).',
  },
  {
    ruleId: 'JO-SSC-030',
    name: 'Contribution wage is the January wage for the year',
    citation: 'Coverage Bylaw 2015, Article 14(أ)-(ب)',
    status: 'corroborated',
    text:
      'Contributions for a calendar year are calculated on the wage subject to contributions paid in January; later ' +
      'changes are ignored except changes backdated to January. A person joining after January contributes on the wage ' +
      'of the month of joining, for that whole month.',
  },
  {
    ruleId: 'JO-SSC-031',
    name: 'A fraction of a month is a full month',
    citation: 'Social Security Law, Article 21(D)',
    status: 'verified',
    text: 'Contributions are paid month by month from the start of employment; a fraction of a month counts as a month.',
  },
  {
    ruleId: 'JO-SSC-032',
    name: 'Payment deadline',
    citation: 'Social Security Law, Article 22(A)-(D)',
    status: 'verified',
    text:
      'Employee and employer contributions are paid in the first 15 days of the following month; 1% default interest per ' +
      'month late; 1% per month fine for missing data; 30% fine for not deducting or not paying on real wages (up to 70% ' +
      'of fines can be waived).',
  },
  {
    ruleId: 'JO-IT-040',
    name: 'Withholding remittance and returns',
    citation: 'Income Tax Law Article 12; Instructions No. 2 of 2019 Articles 5, 6 and 15',
    status: 'verified',
    text:
      'Withheld tax is remitted within 30 days of paying the salary. Monthly lists of employees, salaries and tax withheld ' +
      'are filed the following month; an annual list within 3 months of year end. The employee files the family-status ' +
      'certificate on hiring and on every change; the employer sends ISTD a copy within 30 days. Not remitting is treated ' +
      'as evasion (Article 66).',
  },
  {
    ruleId: 'JO-IT-041',
    name: 'Annual return deadline',
    citation: 'Income Tax Law Articles 13, 17(أ) and 18',
    status: 'corroborated',
    text:
      'The tax period is the calendar year; a return and any balance are due by the end of the fourth month after it ' +
      '(30 April). Whether salary-only employees are exempt from filing depends on a regulation not read.',
  },
] as const;
