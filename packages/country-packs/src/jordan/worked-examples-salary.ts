import { JOD } from './rules.js';
import { fils, salary, family, type WorkedExample } from './worked-example-support.js';

/** Worked examples 1 to 9: salary levels and family situations (see `worked-example-support.ts`). */
export const SALARY_AND_FAMILY_EXAMPLES: readonly WorkedExample[] = [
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
];
