/**
 * Social Security figures that follow a company's own pay practice rather than a rate in the law
 * (ADR-0100). Listed like the statutory rules so the trace names them, and flagged until Social
 * Security confirms them.
 */
export const SSC_COMPANY_PRACTICE_RULES = [
  {
    ruleId: 'JO-SSC-034',
    name: 'Extra salaries a year spread into the contribution wage',
    citation: 'Coverage Bylaw 2015, Article 14; company accountant practice (12 Dec 2026)',
    status: 'unverified',
    text:
      'Where the company pays a 13th (or 14th) salary, its accountant reports basic x (12 + extra) / 12 as the ' +
      'monthly wage subject to contributions. Work adds basic x extra / 12 to a wage it works out from the fixed pay, ' +
      'when no wage is recorded for the year. To be confirmed with Social Security (ADR-0100).',
  },
] as const;
