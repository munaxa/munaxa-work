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
      incomeTaxMinor: fils('54.167'),
      netMinor: fils('1333.333'),
    },
    annual: {
      incomeMinor: JOD(18_000),
      liabilityMinor: JOD(650),
      note: '5,000 × 5% + 4,000 × 10% = 650; twelve months withhold 650.004 (54.167 × 12, the fils rounding).',
    },
    en: 'Taxable for the year 1,500 × 12 − 9,000 = 9,000: 5,000 at 5% (250) + 4,000 at 10% (400) = 650; ÷ 12 = 54.167.',
    ar: 'الخاضع للسنة 1,500 × 12 − 9,000 = 9,000: 5,000 بنسبة 5% (250) + 4,000 بنسبة 10% (400) = 650؛ ÷ 12 = 54.167.',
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
      incomeTaxMinor: JOD(125),
      netMinor: JOD(1_725),
    },
    annual: {
      incomeMinor: JOD(24_000),
      liabilityMinor: JOD(1_500),
      note: '250 + 500 + 750 = 1,500, exactly what twelve months withhold.',
    },
    en: 'Taxable for the year 24,000 − 9,000 = 15,000: 250 + 500 + 750 = 1,500; ÷ 12 = 125.000.',
    ar: 'الخاضع للسنة 24,000 − 9,000 = 15,000: 250 + 500 + 750 = 1,500؛ ÷ 12 = 125.000.',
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
      incomeTaxMinor: fils('29.167'),
      sscEmployeeMinor: JOD(150),
    },
    annual: {
      incomeMinor: JOD(24_000),
      liabilityMinor: JOD(350),
      note: '24,000 − 18,000 = 6,000: 250 + 100.',
    },
    en: 'Personal 9,000 + dependants 9,000 = 18,000 a year (1,500 a month). Taxable for the year 6,000: 250 + 100 = 350; ÷ 12 = 29.167.',
    ar: 'إعفاء شخصي 9,000 + معالين 9,000 = 18,000 سنوياً (1,500 شهرياً). الخاضع للسنة 6,000: 250 + 100 = 350؛ ÷ 12 = 29.167.',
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
    en: '9,000 + 9,000 + 1,000 + 1,000 + 1,000 = 21,000 (1,750 a month). Taxable for the year 3,000 at 5% = 150; ÷ 12 = 12.500.',
    ar: '9,000 + 9,000 + 1,000 + 1,000 + 1,000 = 21,000 (1,750 شهرياً). الخاضع للسنة 3,000 بنسبة 5% = 150؛ ÷ 12 = 12.500.',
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
    en: 'Total 23,000, the Article 9 maximum. Taxable for the year 7,000: 250 + 200 = 450; ÷ 12 = 37.500.',
    ar: 'المجموع 23,000 وهو الحد الأعلى للمادة 9. الخاضع للسنة 7,000: 250 + 200 = 450؛ ÷ 12 = 37.500.',
    authoritative: true,
  },
];
