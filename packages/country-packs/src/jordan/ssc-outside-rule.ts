import type { Rule } from '../core/rules.js';
import type { SscScheme } from './ssc-scheme.js';

/**
 * Workers outside the Social Security Law other than retirement-law members (Social Security Law
 * No. 1 of 2014, Article 4(B)(2) and (3)): staff of foreign missions and workers whose work is not
 * regular. Labour Law workers in this group are owed end-of-service pay by the employer (Labour Law
 * Article 32), which the pack works out on the last payslip (`end-of-service.ts`).
 */
export const OUTSIDE_SSC_OTHER_SCHEME: Rule<SscScheme> = {
  ruleId: 'JO-SSC-006',
  name: 'Other workers outside the Social Security Law',
  legalCategory: 'social_security',
  employeeCategory: 'Foreign or international mission staff; irregular work under 16 days a month',
  description:
    'Not covered by SSC: nothing deducted or paid. Labour Law workers here are owed Art. 32 pay.',
  formula: 'employee = 0; employer = 0',
  effectiveFrom: '2018-01-01',
  citations: [
    { sourceId: 'JO-SSL', article: 'Article 4(B)(2)-(3)' },
    { sourceId: 'JO-LL', article: 'Article 32' },
  ],
  status: 'verified',
  confidence: 'medium',
  requiresDocumentation: true,
  configurable: false,
  notes: 'Set only with evidence on file; every payslip carries a review warning.',
  value: {
    category: 'outside_ssc_other',
    contributes: false,
    ceiling: 'general',
    rates: {
      employeeOldAgeDisabilityDeath: 0n,
      employeeUnemployment: 0n,
      employerOldAgeDisabilityDeath: 0n,
      employerWorkInjury: 0n,
      employerMaternity: 0n,
      employerUnemployment: 0n,
    },
  },
};
