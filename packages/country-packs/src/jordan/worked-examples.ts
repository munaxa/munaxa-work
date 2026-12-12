import { DEFAULT_PROFILE } from './profile.js';
import { JOD } from './rules.js';
import { fils, MONTH, salary, family, type WorkedExample } from './worked-example-support.js';
import { SALARY_AND_FAMILY_EXAMPLES } from './worked-examples-salary.js';

export type { WorkedExample } from './worked-example-support.js';

/**
 * The twenty worked examples: 1 to 9 from `worked-examples-salary.ts`, then 10 to 20 below
 * (disability, shared support, residency, bonus, overtime, salary change, joiner, ceiling, public sector).
 */
export const WORKED_EXAMPLES: readonly WorkedExample[] = [
  ...SALARY_AND_FAMILY_EXAMPLES,
  {
    id: 9,
    title: 'Single employee with documented medical costs',
    assumptions: 'JOD 1,200; JOD 1,400 of documented medical invoices (capped at 1,000).',
    input: salary(1_200, { ...DEFAULT_PROFILE, documentedCosts: { taxpayerMinor: JOD(1_400) } }),
    expected: { monthlyExemptionMinor: fils('833.333'), incomeTaxMinor: fils('18.333') },
    en: '9,000 + 1,000 (cap) = 10,000; taxable for the year 14,400 − 10,000 = 4,400 at 5% = 220; ÷ 12 = 18.333.',
    ar: '9,000 + 1,000 (السقف) = 10,000؛ الخاضع للسنة 14,400 − 10,000 = 4,400 بنسبة 5% = 220؛ ÷ 12 = 18.333.',
    authoritative: true,
  },
  {
    id: 10,
    title: 'Employee with a dependant with a disability',
    assumptions: 'JOD 2,000; certificate; one child with a Higher Council disability certificate.',
    input: salary(2_000, family({ certifiedDisabilityPersons: 1 })),
    expected: { monthlyExemptionMinor: fils('1666.667'), incomeTaxMinor: fils('16.667') },
    en: '18,000 + 2,000 disability = 20,000; taxable for the year 4,000 at 5% = 200; ÷ 12 = 16.667.',
    ar: '18,000 + 2,000 إعاقة = 20,000؛ الخاضع للسنة 4,000 بنسبة 5% = 200؛ ÷ 12 = 16.667.',
    authoritative: true,
  },
  {
    id: 11,
    title: 'Spouse also works and they share the dependants exemption equally',
    assumptions:
      'JOD 1,500; certificate; dependants exemption split 50/50 with the working spouse.',
    input: salary(1_500, family({ dependantsShareBasisPoints: 5_000 })),
    expected: { monthlyExemptionMinor: JOD(1_125), incomeTaxMinor: fils('18.75') },
    en: '9,000 + 4,500 (half) = 13,500; taxable for the year 4,500 at 5% = 225; ÷ 12 = 18.750. Each spouse keeps their own personal exemption.',
    ar: '9,000 + 4,500 (النصف) = 13,500؛ الخاضع للسنة 4,500 بنسبة 5% = 225؛ ÷ 12 = 18.750. لكل من الزوجين إعفاؤه الشخصي.',
    authoritative: true,
  },
  {
    id: 12,
    title: 'Married employee who is not the supporter (spouse claims the dependants exemption)',
    assumptions: 'JOD 1,500; does not claim the dependants exemption.',
    input: salary(1_500),
    expected: { monthlyExemptionMinor: JOD(750), incomeTaxMinor: fils('54.167') },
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
      incomeTaxMinor: JOD(175),
      sscEmployeeMinor: fils('112.5'),
      warning: 'non_resident_no_personal_exemption',
    },
    en: 'No exemptions: taxable for the year 18,000: 250 + 500 + 750 + 600 = 2,100; ÷ 12 = 175.000. Social Security still applies regardless of nationality.',
    ar: 'لا إعفاءات: الخاضع للسنة 18,000: 250 + 500 + 750 + 600 = 2,100؛ ÷ 12 = 175.000. يُطبق الضمان بغض النظر عن الجنسية.',
    authoritative: false,
  },
  {
    id: 14,
    title: 'Resident non-Jordanian employee',
    assumptions: 'JOD 1,500; resident (183+ days); not Jordanian.',
    input: salary(1_500, { ...DEFAULT_PROFILE, nationality: 'non_jordanian' }),
    expected: { monthlyExemptionMinor: JOD(750), incomeTaxMinor: fils('54.167') },
    en: 'Residence, not nationality, gives the personal exemption: same as example 4.',
    ar: 'الإقامة وليس الجنسية هي أساس الإعفاء الشخصي: مثل المثال 4.',
    authoritative: true,
  },
  {
    id: 15,
    title: 'Annual bonus paid in the month',
    assumptions: 'JOD 1,500 salary + JOD 1,500 annual grant in the same month.',
    input: salary(1_500, DEFAULT_PROFILE, [{ code: 'jo.annual_grant', amount: 1_500 }]),
    expected: { incomeTaxMinor: fils('354.167'), sscEmployeeMinor: fils('112.5') },
    en: 'The grant is added to the month (Instructions Art. 3): taxable for the year 3,000 × 12 − 9,000 = 27,000: 2,500 + 7,000 × 25% (1,750) = 4,250; ÷ 12 = 354.167. It is excluded from the Social Security wage (Bylaw Art. 11).',
    ar: 'تُضاف المنحة إلى الشهر (التعليمات المادة 3): الخاضع للسنة 3,000 × 12 − 9,000 = 27,000: 2,500 + 7,000 × 25% (1,750) = 4,250؛ ÷ 12 = 354.167. ولا تدخل في أجر الضمان (النظام المادة 11).',
    authoritative: true,
  },
  {
    id: 16,
    title: 'Overtime',
    assumptions: 'JOD 1,000 salary + JOD 200 overtime.',
    input: salary(1_000, DEFAULT_PROFILE, [{ code: 'jo.overtime', amount: 200 }]),
    expected: { incomeTaxMinor: fils('24.167'), sscEmployeeMinor: JOD(75) },
    en: 'Overtime is taxable (5,400 taxable for the year: 250 + 40 = 290; ÷ 12 = 24.167) but excluded from the Social Security wage.',
    ar: 'العمل الإضافي خاضع للضريبة (الخاضع للسنة 5,400: 250 + 40 = 290؛ ÷ 12 = 24.167) لكنه مستثنى من أجر الضمان.',
    authoritative: true,
  },
  {
    id: 17,
    title: 'Salary rises during the year',
    assumptions:
      'JOD 1,000 January to June, JOD 1,500 July to December; January wage 1,000 reported to SSC.',
    input: salary(1_500, {
      ...DEFAULT_PROFILE,
      ssc: {
        category: 'private_sector',
        contributionWages: [{ year: 2026, wageMinor: JOD(1_000) }],
      },
    }),
    expected: { incomeTaxMinor: fils('54.167'), sscEmployeeMinor: JOD(75) },
    annual: {
      incomeMinor: JOD(15_000),
      liabilityMinor: JOD(350),
      note: 'Withheld 6 × 12.500 + 6 × 54.167 = 400.002; liability 6,000 taxable = 350; 50.002 refunded on the return.',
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
      note: '750 + 9 × 1,500 = 14,250; taxable 5,250 = 250 + 25 = 275. Withheld 9 × 54.167 = 487.503, so 212.503 is refunded on the annual return.',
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
      incomeTaxMinor: fils('854.167'),
      netMinor: fils('3865.858'),
    },
    en: 'SSC on the 3,733 ceiling only. Taxable for the year 51,000: 2,500 + 31,000 × 25% (7,750) = 10,250; ÷ 12 = 854.167.',
    ar: 'الضمان على السقف 3,733 فقط. الخاضع للسنة 51,000: 2,500 + 31,000 × 25% (7,750) = 10,250؛ ÷ 12 = 854.167.',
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
