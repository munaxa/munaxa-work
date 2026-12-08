import type { Rule } from '../core/rules.js';
import type { SscBranchRates } from './ssc-rules.js';

/** The 5.5% employee rate the owner has seen: confirmed history, never a current rate. */
export const SSC_HISTORICAL: readonly Rule<SscBranchRates>[] = [
  {
    ruleId: 'JO-SSC-H01',
    name: 'Old-age step-up schedule 2014 to 2017 (private sector)',
    legalCategory: 'social_security',
    employeeCategory: 'Private-sector insured workers, 2014 to 2017',
    description:
      'The employee old-age, disability and death share started at 5.5% and rose 0.25% each January to 6.5%; the employer ' +
      'share started at 9% and rose 0.5% each January to 11%. A 5.5% (or 6.5% with unemployment) deduction on an old payslip ' +
      'is explained by this schedule. No current statutory category with a 5% employee rate was found.',
    formula: 'historical only',
    effectiveFrom: '2014-01-01',
    effectiveTo: '2017-12-31',
    citations: [{ sourceId: 'JO-SSL', article: 'Article 59(A)(1)-(2)' }],
    status: 'historical',
    confidence: 'medium',
    requiresDocumentation: false,
    configurable: false,
    notes:
      'Whether 2014 is the base year or the first increase is not stated, so per-year figures are not given.',
    value: {
      employeeOldAgeDisabilityDeath: 550n,
      employeeUnemployment: 100n,
      employerOldAgeDisabilityDeath: 900n,
      employerWorkInjury: 200n,
      employerMaternity: 75n,
      employerUnemployment: 50n,
    },
  },
];
