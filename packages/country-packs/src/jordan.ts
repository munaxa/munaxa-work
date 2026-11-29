import type { CountryPack } from './country-pack.js';

/**
 * Jordan (JO): the **scaffold** of a pack. No rate, threshold, bracket or formula is written here,
 * and none may be until a Jordanian payroll specialist has supplied it from primary sources.
 *
 * What it does hold is the list of areas a Jordanian payroll needs settled, each as the question
 * the specialist must answer, so the work can be commissioned and checked against something. The
 * list is a starting point for that conversation, not a legal statement: the specialist may add,
 * merge or remove areas.
 *
 * Currency facts are not statutory content: the Jordanian dinar (JOD) has three minor-unit digits
 * under ISO 4217, which is what Work's legal entities already record.
 */
export const jordanPack: CountryPack = {
  countryCode: 'JO',
  packId: 'jo-payroll',
  version: '0.0.0-scaffold',
  status: 'scaffold',
  currencyCode: 'JOD',
  currencyExponent: 3,
  areas: [
    {
      code: 'social-security',
      title: 'Social security contributions',
      openQuestion:
        'Which earnings are subject, what employee and employer shares apply, what ceilings or ' +
        'floors exist, and how are non-Jordanian employees treated?',
    },
    {
      code: 'income-tax',
      title: 'Employment income tax withholding',
      openQuestion:
        'What exemptions and brackets apply to employment income, how is monthly withholding ' +
        'derived from the annual liability, and what must be reported to the tax authority?',
    },
    {
      code: 'end-of-service',
      title: 'End of service entitlement',
      openQuestion:
        'When is an end of service payment due, how is it calculated, and how does it interact ' +
        'with social security coverage?',
    },
    {
      code: 'overtime',
      title: 'Overtime premiums',
      openQuestion:
        'What premium applies to overtime on working days, rest days and public holidays, and ' +
        'which employees are excluded?',
    },
    {
      code: 'leave-pay',
      title: 'Pay during statutory leave',
      openQuestion:
        'How are annual, sick, maternity and other statutory leave paid, and when may unused ' +
        'annual leave be paid out?',
    },
    {
      code: 'payment-file',
      title: 'Salary payment and reporting files',
      openQuestion:
        'Which bank or authority file formats must a Jordanian payroll produce, and with which ' +
        'fields?',
    },
  ],
  sources: [],
  goldenCases: [],
};
