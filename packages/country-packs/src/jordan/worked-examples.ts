import { DEFAULT_PROFILE, type JordanEmployeeProfile } from './profile.js';
import type { JordanPayslipInput } from './payslip.js';
import { JOD } from './rules.js';

/**
 * Twenty worked payroll examples, each with its expected figures **computed by hand** from the
 * rules (not copied from the engine's output). The test suite runs every one through the engine
 * and the report prints the engine's trace beside these expectations, so the handbook, the code
 * and the arithmetic are checked against each other.
 *
 * All examples are a 2026 month unless stated, a private-sector employer, and amounts in fils.
 */
export interface WorkedExample {
  readonly id: number;
  readonly title: string;
  readonly assumptions: string;
  readonly input: JordanPayslipInput;
  readonly expected: {
    readonly sscEmployeeMinor?: bigint;
    readonly sscEmployerMinor?: bigint;
    readonly monthlyExemptionMinor?: bigint;
    readonly incomeTaxMinor?: bigint;
    readonly nationalContributionMinor?: bigint;
    readonly netMinor?: bigint;
    readonly employerCostMinor?: bigint;
    /** A warning code the example must raise. */
    readonly warning?: string;
  };
  /** Annual-return check: income for the year and the Article 11 liability, by hand. */
  readonly annual?: {
    readonly incomeMinor: bigint;
    readonly liabilityMinor: bigint;
    readonly note: string;
  };
  readonly en: string;
  readonly ar: string;
  readonly authoritative: boolean;
}

const fils = (value: string): bigint => {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole) * 1_000n + BigInt(fraction.padEnd(3, '0').slice(0, 3));
};

const MONTH = { periodStart: '2026-03-01', periodEnd: '2026-03-31' } as const;

const salary = (
  amount: number,
  profile: JordanEmployeeProfile = DEFAULT_PROFILE,
  extra: readonly { code: string; amount: number }[] = [],
): JordanPayslipInput => ({
  ...MONTH,
  paid: [
    { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amountMinor: JOD(amount) },
    ...extra.map((line) => ({
      componentCode: line.code,
      payrollTreatmentCode: line.code,
      amountMinor: JOD(line.amount),
    })),
  ],
  payReductionsMinor: 0n,
  recurring: [
    { componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', fullMonthAmountMinor: JOD(amount) },
  ],
  profile,
});

const family = (overrides: Partial<JordanEmployeeProfile> = {}): JordanEmployeeProfile => ({
  ...DEFAULT_PROFILE,
  familyStatusCertificateFiled: true,
  claimsDependantsExemption: true,
  ...overrides,
});

export const WORKED_EXAMPLES: readonly WorkedExample[] = [
  {
    id: 1,
    title: 'Single employee, JOD 500 a month',
    assumptions: 'Resident, no certificate, private sector.',
    input: salary(500),
    expected: {
      sscEmployeeMinor: fils('37.5'),
      sscEmployerMinor: fils('71.25'),
      monthlyExemptionMinor: JOD(750),
      incomeTaxMinor: 0n,
      netMinor: fils('462.5'),
      employerCostMinor: fils('571.25'),
    },
    annual: {
      incomeMinor: JOD(6_000),
      liabilityMinor: 0n,
      note: '6,000 is below the 9,000 personal exemption.',
    },
    en: 'Pay is below one twelfth of the personal exemption (750), so no income tax. Social Security 7.5% is deducted; the employer pays 14.25% on top.',
    ar: 'الراتب أقل من جزء من اثني عشر من الإعفاء الشخصي (750)، فلا ضريبة دخل. يُقتطع 7.5% للضمان، ويدفع صاحب العمل 14.25% إضافية.',
    authoritative: true,
  },
  {
    id: 2,
    title: 'Single employee, JOD 750 a month',
    assumptions: 'Resident, no certificate.',
    input: salary(750),
    expected: {
      sscEmployeeMinor: fils('56.25'),
      sscEmployerMinor: fils('106.875'),
      incomeTaxMinor: 0n,
      netMinor: fils('693.75'),
    },
    annual: {
      incomeMinor: JOD(9_000),
      liabilityMinor: 0n,
      note: 'Exactly the personal exemption.',
    },
    en: 'Pay equals the monthly exemption exactly: taxable income is zero.',
    ar: 'الراتب يساوي الإعفاء الشهري تماماً: الدخل الخاضع صفر.',
    authoritative: true,
  },
  {
    id: 3,
    title: 'Single employee, JOD 1,000 a month',
    assumptions: 'Resident, no certificate.',
    input: salary(1_000),
    expected: {
      sscEmployeeMinor: JOD(75),
      sscEmployerMinor: fils('142.5'),
      incomeTaxMinor: fils('12.5'),
      netMinor: fils('912.5'),
    },
    annual: {
      incomeMinor: JOD(12_000),
      liabilityMinor: JOD(150),
      note: '3,000 × 5% = 150 = 12 × 12.500.',
    },
    en: '250 above the monthly exemption, all in the 5% band: 12.500 a month.',
    ar: '250 ديناراً فوق الإعفاء الشهري، كلها في شريحة 5%: 12.500 دينار شهرياً.',
    authoritative: true,
  },
  {
    id: 4,
    title: 'Single employee, JOD 1,500 a month',
    assumptions: 'Resident, no certificate.',
    input: salary(1_500),
    expected: {
      sscEmployeeMinor: fils('112.5'),
      sscEmployerMinor: fils('213.75'),
      incomeTaxMinor: fils('54.2'),
      netMinor: fils('1333.3'),
    },
    annual: {
      incomeMinor: JOD(18_000),
      liabilityMinor: JOD(650),
      note: '5,000 × 5% + 4,000 × 10% = 650; twelve months withhold 650.400 because the monthly bands are 416, not 416.667.',
    },
    en: 'Taxable 750: 416 at 5% (20.800) + 334 at 10% (33.400) = 54.200.',
    ar: 'الخاضع 750: 416 بنسبة 5% (20.800) + 334 بنسبة 10% (33.400) = 54.200.',
    authoritative: true,
  },
  {
    id: 5,
    title: 'Single employee, JOD 2,000 a month',
    assumptions: 'Resident, no certificate.',
    input: salary(2_000),
    expected: {
      sscEmployeeMinor: JOD(150),
      sscEmployerMinor: JOD(285),
      incomeTaxMinor: fils('125.2'),
      netMinor: fils('1724.8'),
    },
    annual: {
      incomeMinor: JOD(24_000),
      liabilityMinor: JOD(1_500),
      note: '250 + 500 + 750 = 1,500 vs 1,502.400 withheld.',
    },
    en: 'Taxable 1,250: 20.800 + 41.600 + 62.400 + 2 × 20% (0.400) = 125.200.',
    ar: 'الخاضع 1,250: 20.800 + 41.600 + 62.400 + 2 × 20% (0.400) = 125.200.',
    authoritative: true,
  },
  {
    id: 6,
    title: 'Married, no children, certificate filed',
    assumptions:
      'JOD 2,000 a month; supports the spouse; dependants exemption claimed with certificate.',
    input: salary(2_000, family()),
    expected: {
      monthlyExemptionMinor: JOD(1_500),
      incomeTaxMinor: fils('29.2'),
      sscEmployeeMinor: JOD(150),
    },
    annual: {
      incomeMinor: JOD(24_000),
      liabilityMinor: JOD(350),
      note: '24,000 − 18,000 = 6,000: 250 + 100.',
    },
    en: 'Personal 9,000 + dependants 9,000 = 18,000 a year (1,500 a month). Taxable 500: 20.800 + 8.400.',
    ar: 'إعفاء شخصي 9,000 + معالين 9,000 = 18,000 سنوياً (1,500 شهرياً). الخاضع 500: 20.800 + 8.400.',
    authoritative: true,
  },
  {
    id: 7,
    title: 'Married with one child, documented costs',
    assumptions:
      'JOD 2,000; certificate; documented costs of JOD 1,000 each for taxpayer, spouse and the child.',
    input: salary(
      2_000,
      family({
        documentedCosts: {
          taxpayerMinor: JOD(1_000),
          spouseMinor: JOD(1_000),
          childrenMinor: [JOD(1_000)],
        },
      }),
    ),
    expected: { monthlyExemptionMinor: JOD(1_750), incomeTaxMinor: fils('12.5') },
    en: '9,000 + 9,000 + 1,000 + 1,000 + 1,000 = 21,000 (1,750 a month). Taxable 250 at 5%.',
    ar: '9,000 + 9,000 + 1,000 + 1,000 + 1,000 = 21,000 (1,750 شهرياً). الخاضع 250 بنسبة 5%.',
    authoritative: true,
  },
  {
    id: 8,
    title: 'Married with three children, all exemptions documented',
    assumptions:
      'JOD 2,500; certificate; JOD 1,000 documented for taxpayer, spouse and each of three children.',
    input: salary(
      2_500,
      family({
        documentedCosts: {
          taxpayerMinor: JOD(1_000),
          spouseMinor: JOD(1_000),
          childrenMinor: [JOD(1_000), JOD(1_000), JOD(1_000)],
        },
      }),
    ),
    expected: {
      monthlyExemptionMinor: fils('1916.667'),
      incomeTaxMinor: fils('37.5'),
      sscEmployeeMinor: fils('187.5'),
    },
    annual: {
      incomeMinor: JOD(30_000),
      liabilityMinor: JOD(450),
      note: '30,000 − 23,000 = 7,000: 250 + 200.',
    },
    en: 'Total 23,000, the Article 9 maximum. Taxable 583.333, rounded down to 583: 20.800 + 16.700.',
    ar: 'المجموع 23,000 وهو الحد الأعلى للمادة 9. الخاضع 583.333 مقرباً إلى 583: 20.800 + 16.700.',
    authoritative: true,
  },
  {
    id: 9,
    title: 'Single employee with documented medical costs',
    assumptions: 'JOD 1,200; JOD 1,400 of documented medical invoices (capped at 1,000).',
    input: salary(1_200, { ...DEFAULT_PROFILE, documentedCosts: { taxpayerMinor: JOD(1_400) } }),
    expected: { monthlyExemptionMinor: fils('833.333'), incomeTaxMinor: fils('18.3') },
    en: '9,000 + 1,000 (cap) = 10,000; taxable 366.667 rounded down to 366 at 5%.',
    ar: '9,000 + 1,000 (السقف) = 10,000؛ الخاضع 366.667 مقرباً إلى 366 بنسبة 5%.',
    authoritative: true,
  },
  {
    id: 10,
    title: 'Employee with a dependant with a disability',
    assumptions: 'JOD 2,000; certificate; one child with a Higher Council disability certificate.',
    input: salary(2_000, family({ certifiedDisabilityPersons: 1 })),
    expected: { monthlyExemptionMinor: fils('1666.667'), incomeTaxMinor: fils('16.65') },
    en: '18,000 + 2,000 disability = 20,000; taxable 333 at 5%.',
    ar: '18,000 + 2,000 إعاقة = 20,000؛ الخاضع 333 بنسبة 5%.',
    authoritative: true,
  },
  {
    id: 11,
    title: 'Spouse also works and they share the dependants exemption equally',
    assumptions:
      'JOD 1,500; certificate; dependants exemption split 50/50 with the working spouse.',
    input: salary(1_500, family({ dependantsShareBasisPoints: 5_000 })),
    expected: { monthlyExemptionMinor: JOD(1_125), incomeTaxMinor: fils('18.75') },
    en: '9,000 + 4,500 (half) = 13,500; taxable 375 at 5%. Each spouse keeps their own personal exemption.',
    ar: '9,000 + 4,500 (النصف) = 13,500؛ الخاضع 375 بنسبة 5%. لكل من الزوجين إعفاؤه الشخصي.',
    authoritative: true,
  },
  {
    id: 12,
    title: 'Married employee who is not the supporter (spouse claims the dependants exemption)',
    assumptions: 'JOD 1,500; does not claim the dependants exemption.',
    input: salary(1_500),
    expected: { monthlyExemptionMinor: JOD(750), incomeTaxMinor: fils('54.2') },
    en: 'Being married gives no exemption by itself. Only the personal exemption applies; the result equals a single employee’s.',
    ar: 'الزواج وحده لا يمنح إعفاءً. يُطبق الإعفاء الشخصي فقط، والنتيجة مثل الموظف الأعزب.',
    authoritative: true,
  },
  {
    id: 13,
    title: 'Non-resident non-Jordanian employee',
    assumptions: 'JOD 1,500; fewer than 183 days in Jordan; not Jordanian.',
    input: salary(1_500, {
      ...DEFAULT_PROFILE,
      residency: 'non_resident',
      nationality: 'non_jordanian',
    }),
    expected: {
      monthlyExemptionMinor: 0n,
      incomeTaxMinor: fils('175.2'),
      sscEmployeeMinor: fils('112.5'),
      warning: 'non_resident_no_personal_exemption',
    },
    en: 'No exemptions: 20.800 + 41.600 + 62.400 + 252 × 20% (50.400) = 175.200. Social Security still applies regardless of nationality.',
    ar: 'لا إعفاءات: 20.800 + 41.600 + 62.400 + 252 × 20% (50.400) = 175.200. يُطبق الضمان بغض النظر عن الجنسية.',
    authoritative: false,
  },
  {
    id: 14,
    title: 'Resident non-Jordanian employee',
    assumptions: 'JOD 1,500; resident (183+ days); not Jordanian.',
    input: salary(1_500, { ...DEFAULT_PROFILE, nationality: 'non_jordanian' }),
    expected: { monthlyExemptionMinor: JOD(750), incomeTaxMinor: fils('54.2') },
    en: 'Residence, not nationality, gives the personal exemption: same as example 4.',
    ar: 'الإقامة وليس الجنسية هي أساس الإعفاء الشخصي: مثل المثال 4.',
    authoritative: true,
  },
  {
    id: 15,
    title: 'Annual bonus paid in the month',
    assumptions: 'JOD 1,500 salary + JOD 1,500 annual grant in the same month.',
    input: salary(1_500, DEFAULT_PROFILE, [{ code: 'jo.annual_grant', amount: 1_500 }]),
    expected: { incomeTaxMinor: fils('354.5'), sscEmployeeMinor: fils('112.5') },
    en: 'The grant is added to the month (Instructions Art. 3): taxable 2,250 = 208.000 + 586 × 25% (146.500). It is excluded from the Social Security wage (Bylaw Art. 11).',
    ar: 'تُضاف المنحة إلى الشهر (التعليمات المادة 3): الخاضع 2,250 = 208.000 + 586 × 25% (146.500). ولا تدخل في أجر الضمان (النظام المادة 11).',
    authoritative: true,
  },
  {
    id: 16,
    title: 'Overtime',
    assumptions: 'JOD 1,000 salary + JOD 200 overtime.',
    input: salary(1_000, DEFAULT_PROFILE, [{ code: 'jo.overtime', amount: 200 }]),
    expected: { incomeTaxMinor: fils('24.2'), sscEmployeeMinor: JOD(75) },
    en: 'Overtime is taxable (450 taxable: 20.800 + 3.400) but excluded from the Social Security wage.',
    ar: 'العمل الإضافي خاضع للضريبة (الخاضع 450: 20.800 + 3.400) لكنه مستثنى من أجر الضمان.',
    authoritative: true,
  },
  {
    id: 17,
    title: 'Salary rises during the year',
    assumptions:
      'JOD 1,000 January to June, JOD 1,500 July to December; January wage 1,000 reported to SSC.',
    input: salary(1_500, {
      ...DEFAULT_PROFILE,
      ssc: { category: 'private_sector', reportedContributionWageMinor: JOD(1_000) },
    }),
    expected: { incomeTaxMinor: fils('54.2'), sscEmployeeMinor: JOD(75) },
    annual: {
      incomeMinor: JOD(15_000),
      liabilityMinor: JOD(350),
      note: 'Withheld 6 × 12.500 + 6 × 54.200 = 400.200; liability 6,000 taxable = 350; 50.200 refunded on the return.',
    },
    en: 'Each month is withheld on what it pays. SSC stays on the January wage for the year (Bylaw Art. 14).',
    ar: 'يُقتطع كل شهر على ما يُدفع فيه. ويبقى الضمان على أجر كانون الثاني طوال السنة (النظام المادة 14).',
    authoritative: true,
  },
  {
    id: 18,
    title: 'Joins on 16 March (half month)',
    assumptions: 'Monthly salary JOD 1,500; paid 750 for the half month.',
    input: {
      ...MONTH,
      paid: [{ componentCode: 'BASIC', payrollTreatmentCode: 'jo.basic', amountMinor: JOD(750) }],
      payReductionsMinor: 0n,
      recurring: [
        {
          componentCode: 'BASIC',
          payrollTreatmentCode: 'jo.basic',
          fullMonthAmountMinor: JOD(1_500),
        },
      ],
      profile: DEFAULT_PROFILE,
    },
    expected: { incomeTaxMinor: 0n, sscEmployeeMinor: fils('112.5') },
    annual: {
      incomeMinor: JOD(14_250),
      liabilityMinor: JOD(275),
      note: '750 + 9 × 1,500 = 14,250; taxable 5,250 = 250 + 25 = 275. Withheld 9 × 54.200 = 487.800, so 212.800 is refunded on the annual return.',
    },
    en: 'Tax is on the 750 actually paid (nil). Social Security is on the full monthly wage: a fraction of a month counts as a month (Law Art. 21(D)).',
    ar: 'الضريبة على 750 المدفوعة فعلاً (لا شيء). والضمان على الأجر الشهري كاملاً: كسر الشهر يُعتبر شهراً (القانون المادة 21(د)).',
    authoritative: true,
  },
  {
    id: 19,
    title: 'Salary above the Social Security ceiling',
    assumptions: 'JOD 5,000 a month in 2026.',
    input: salary(5_000),
    expected: {
      sscEmployeeMinor: fils('279.975'),
      sscEmployerMinor: fils('531.953'),
      incomeTaxMinor: fils('854.5'),
      netMinor: fils('3865.525'),
    },
    en: 'SSC on the 3,733 ceiling only. Taxable 4,250: 208.000 + 2,586 × 25% (646.500).',
    ar: 'الضمان على السقف 3,733 فقط. الخاضع 4,250: 208.000 + 2,586 × 25% (646.500).',
    authoritative: true,
  },
  {
    id: 20,
    title: 'Public-sector (civil) employee insured with SSC',
    assumptions: 'JOD 1,000 a month; government department.',
    input: salary(1_000, { ...DEFAULT_PROFILE, ssc: { category: 'public_sector_civil' } }),
    expected: {
      sscEmployeeMinor: JOD(65),
      sscEmployerMinor: JOD(130),
      incomeTaxMinor: fils('12.5'),
    },
    en: 'Employee 6.5% (no unemployment insurance), employer 13% (no maternity or unemployment).',
    ar: 'المؤمن عليه 6.5% (بدون تأمين التعطل)، وصاحب العمل 13% (بدون الأمومة والتعطل).',
    authoritative: true,
  },
];
