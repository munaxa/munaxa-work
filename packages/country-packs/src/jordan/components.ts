/**
 * How each kind of pay is treated for Jordanian income tax and for Social Security — separately,
 * because the two laws draw the line in different places.
 *
 * Income tax (Income Tax Law Article 2, "income from employment"): salaries, wages, allowances,
 * bonuses and any other cash or in-kind benefit are taxable unless Article 4 exempts them.
 *
 * Social Security (Coverage Bylaw 2015, Articles 10 and 11): an item is in the contribution wage
 * when it is general, fixed, continuous and earned for the work, and Article 11(أ) lists items that
 * are excluded whatever they are called (overtime, annual grants, representation, telephone,
 * travel tickets, leave encashment, bonuses without fixity, …). Renaming an item does not move it
 * (Article 11(ج)).
 *
 * The key is the component's `payrollTreatmentCode`, which a tenant sets in Compensation. A code the
 * pack does not know is taxed (Article 2 is broad) and included in the contribution wage, and the
 * payslip carries a warning asking for the component to be classified: over-withholding is refunded
 * on the annual return, while under-paying SSC on real wages carries a 30% fine (Article 22(C)).
 */

export type TaxTreatment = 'taxable' | 'exempt' | 'end_of_service' | 'unconfirmed';
export type SscTreatment = 'included' | 'excluded' | 'unconfirmed';

export interface ComponentClass {
  readonly code: string;
  readonly label: string;
  readonly labelAr: string;
  readonly tax: TaxTreatment;
  readonly ssc: SscTreatment;
  readonly taxReference: string;
  readonly sscReference: string;
  readonly conditions: string;
}

const TAXABLE = 'Income Tax Law Art. 2 (income from employment)';
const SSC_TESTS = 'Coverage Bylaw Art. 10 (general, fixed, continuous, earned)';
const SSC_EXCLUDED = 'Coverage Bylaw Art. 11(أ)';

export const COMPONENT_CLASSES: readonly ComponentClass[] = [
  {
    code: 'jo.basic',
    label: 'Basic salary',
    labelAr: 'الراتب الأساسي',
    tax: 'taxable',
    ssc: 'included',
    taxReference: TAXABLE,
    sscReference: SSC_TESTS,
    conditions: 'Always both.',
  },
  {
    code: 'jo.fixed_allowance',
    label: 'Fixed monthly allowance (housing, transport, cost of living, cash food)',
    labelAr: 'علاوة أو بدل شهري ثابت (سكن، مواصلات، غلاء معيشة، بدل طعام نقدي)',
    tax: 'taxable',
    ssc: 'included',
    taxReference: TAXABLE,
    sscReference: SSC_TESTS,
    conditions:
      'Included for SSC when paid to everyone in the grade, fixed in amount, every month. Food in kind is excluded ' +
      '(use jo.meal_in_kind).',
  },
  {
    code: 'jo.site_allowance',
    label: 'Site or work-location allowance (outside Social Security)',
    labelAr: 'بدل موقع أو مكان عمل (خارج الضمان الاجتماعي)',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_TESTS}: not general to the grade or not continuous`,
    conditions:
      'Owner decision 12 Dec 2026 (ADR-0100), as the company accountant applies it: paid only while the employee works ' +
      'at a site, so it fails the general or continuous test and is left out of the contribution wage. Taxed like any ' +
      'allowance. An allowance paid to everyone in the grade every month is jo.fixed_allowance.',
  },
  {
    code: 'jo.fixed_incentive',
    label: 'Fixed monthly incentive or bonus',
    labelAr: 'حافز أو مكافأة شهرية ثابتة',
    tax: 'taxable',
    ssc: 'included',
    taxReference: TAXABLE,
    sscReference: SSC_TESTS,
    conditions: 'Meets all four Article 10 tests. A discretionary bonus is jo.variable_bonus.',
  },
  {
    code: 'jo.sales_commission',
    label: 'Sales or collection commission',
    labelAr: 'العمولة التجارية لموظفي المبيعات والتحصيل',
    tax: 'taxable',
    ssc: 'included',
    taxReference: TAXABLE,
    sscReference: 'Coverage Bylaw Art. 11(أ) item 9 exception',
    conditions: 'Commission of sales and collection staff is not excluded.',
  },
  {
    code: 'jo.overtime',
    label: 'Overtime',
    labelAr: 'بدل العمل الإضافي',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} item 1`,
    conditions: 'Hours beyond legal working hours.',
  },
  {
    code: 'jo.annual_grant',
    label: 'Annual grant or occasion bonus (13th/14th salary, Eid bonus)',
    labelAr: 'المنح السنوية',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: `${TAXABLE}; Instructions No. 2/2019 Art. 3 (added to the month paid)`,
    sscReference: `${SSC_EXCLUDED} item 2`,
    conditions: 'Taxed in the month it is paid, together with the salary.',
  },
  {
    code: 'jo.variable_bonus',
    label: 'Performance bonus or incentive without fixity',
    labelAr: 'المكافآت والحوافز التي لا تحمل صفة الثبات',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} item 10`,
    conditions: 'Discretionary or variable in amount.',
  },
  {
    code: 'jo.profit_percentage',
    label: 'Percentage of revenue or profit',
    labelAr: 'النسب المئوية من الإيرادات أو الأرباح',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} item 9`,
    conditions: 'Except sales and collection commission.',
  },
  {
    code: 'jo.representation',
    label: 'Representation allowance',
    labelAr: 'بدل التمثيل',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} item 4`,
    conditions: '',
  },
  {
    code: 'jo.hospitality',
    label: 'Hospitality allowance',
    labelAr: 'بدل الضيافة',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} item 8`,
    conditions: '',
  },
  {
    code: 'jo.telephone',
    label: 'Telephone allowance',
    labelAr: 'بدل الهاتف',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} item 19`,
    conditions: '',
  },
  {
    code: 'jo.clothing_allowance',
    label: 'Clothing or laundry allowance (cash)',
    labelAr: 'بدل الملابس أو غسلها (نقدي)',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} items 5 and 17`,
    conditions:
      'Uniforms and work equipment provided in kind are tax exempt (Art. 4) and are not pay.',
  },
  {
    code: 'jo.meal_in_kind',
    label: 'Meals or accommodation provided at the work site',
    labelAr: 'الطعام والسكن المقدم في موقع العمل',
    tax: 'exempt',
    ssc: 'excluded',
    taxReference: 'Income Tax Law Art. 4',
    sscReference: `${SSC_EXCLUDED} item 6 (food in kind)`,
    conditions: 'In kind at the work site only; a cash food allowance is jo.fixed_allowance.',
  },
  {
    code: 'jo.expatriation',
    label: 'Expatriation or temporary work-abroad allowance',
    labelAr: 'بدل الغربة والعلاوات المؤقتة خارج المملكة',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: `${TAXABLE}; Art. 4 exempts it only for diplomats and public employees`,
    sscReference: `${SSC_EXCLUDED} items 7 and 11`,
    conditions: 'Private-sector employees: taxable.',
  },
  {
    code: 'jo.education_allowance',
    label: 'Children’s education allowance',
    labelAr: 'بدل تعليم الأبناء',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} item 13`,
    conditions: '',
  },
  {
    code: 'jo.travel_ticket',
    label: 'Travel ticket allowance',
    labelAr: 'بدل تذاكر السفر',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} item 16`,
    conditions: '',
  },
  {
    code: 'jo.leave_encashment',
    label: 'Cash in lieu of paid leave',
    labelAr: 'البدل النقدي عن الإجازات مدفوعة الأجر',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} item 12`,
    conditions: '',
  },
  {
    code: 'jo.board_remuneration',
    label: 'Board or committee remuneration',
    labelAr: 'مكافآت أعضاء مجالس الإدارة واللجان',
    tax: 'taxable',
    ssc: 'excluded',
    taxReference: TAXABLE,
    sscReference: `${SSC_EXCLUDED} items 14, 15 and 18`,
    conditions:
      'A permanent statutory committee of full-time public employees is the exception (Art. 11(د)).',
  },
  {
    code: 'jo.expense_reimbursement',
    label: 'Reimbursement of business expenses against receipts',
    labelAr: 'رد نفقات العمل مقابل فواتير',
    tax: 'unconfirmed',
    ssc: 'excluded',
    taxReference: 'Not addressed in the articles read',
    sscReference: 'Not remuneration for work (Law Art. 2 "Wage")',
    conditions:
      'Repaying the employer’s own costs is not pay for work. The tax text read does not say so expressly, so it is taxed ' +
      'with a warning until a specialist confirms. A flat allowance is not a reimbursement.',
  },
  {
    code: 'jo.car_use',
    label: 'Payment for using a car for work',
    labelAr: 'بدل استخدام السيارة لأغراض العمل',
    tax: 'taxable',
    ssc: 'unconfirmed',
    taxReference: TAXABLE,
    sscReference: 'Coverage Bylaw Art. 11(ب)',
    conditions:
      'SSC adds the transport allowance of same-grade peers (or up to 5% of the wage) rather than the payment itself. ' +
      'Included in full with a warning until the peer amount is supplied.',
  },
  {
    code: 'jo.end_of_service',
    label: 'End-of-service gratuity',
    labelAr: 'مكافأة نهاية الخدمة',
    tax: 'end_of_service',
    ssc: 'excluded',
    taxReference: 'Income Tax Law Art. 4; Instructions No. 2/2019 Art. 4',
    sscReference: 'Not a monthly wage',
    conditions:
      'Exempt for service to 31/12/2009, 50% exempt for 2010 to 2014, first JOD 15,000 exempt for service from 2015; the ' +
      'rest is withheld at 9% (plus 1% national contribution above JOD 200,000). Not taxed through the monthly table.',
  },
];

/** Treatment codes already used by Munaxa Work fixtures and defaults, read as basic salary. */
const GENERIC_ALIASES: Readonly<Record<string, string>> = {
  ordinary: 'jo.basic',
  basic: 'jo.basic',
  taxable: 'jo.basic',
};

const UNKNOWN: Omit<ComponentClass, 'code'> = {
  label: 'Unclassified component',
  labelAr: 'بند غير مصنف',
  tax: 'taxable',
  ssc: 'unconfirmed',
  taxReference: TAXABLE,
  sscReference: SSC_TESTS,
  conditions:
    'Classify the component; until then it is taxed and included in the contribution wage.',
};

export const classifyComponent = (payrollTreatmentCode: string): ComponentClass => {
  const code = GENERIC_ALIASES[payrollTreatmentCode] ?? payrollTreatmentCode;
  return (
    COMPONENT_CLASSES.find((entry) => entry.code === code) ?? {
      code: payrollTreatmentCode,
      ...UNKNOWN,
    }
  );
};

export const isKnownComponent = (payrollTreatmentCode: string): boolean =>
  COMPONENT_CLASSES.some(
    (entry) => entry.code === (GENERIC_ALIASES[payrollTreatmentCode] ?? payrollTreatmentCode),
  );
