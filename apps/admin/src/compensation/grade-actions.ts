'use server';

import { apiSend } from '../shell/api-write';
import { backOf, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';
import { exponentOf, isCurrencyCode, minorUnits } from '../payroll/currency';

/**
 * Salary grades (owner test 20 Dec 2026, "Build grade forms"): a grade is a salary range, lowest
 * to highest, and may carry steps (fixed amounts inside it). Compensation's own commands, behind
 * its plan permission; a salary given in a grade outside its range is refused by Compensation.
 */

/** Lower-case letters, digits and hyphens, from the English name: the code stays internal. */
const codeOf = (name: string): string => {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 30);
  const suffix = Date.now().toString(36).slice(-5);
  return `${base === '' ? 'grade' : base}-${suffix}`;
};

const money = (amountMinor: bigint, currencyCode: string) => ({
  amountMinor: amountMinor.toString(),
  currencyCode,
  currencyExponent: exponentOf(currencyCode),
});

const amountOf = (form: FormData, field: string, currency: string): bigint | undefined => {
  const minor = minorUnits(text(form, field).replace(/,/g, ''), currency);
  return minor === undefined ? undefined : BigInt(minor);
};

export const defineGrade = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const currency = text(form, 'currencyCode');
  if (!isCurrencyCode(currency)) return refuse(back, 'admin.paySetup.currencyInvalid');
  const en = text(form, 'nameEn').trim();
  const ar = text(form, 'nameAr').trim() || en;
  if (en === '' || en.length > 120 || ar.length > 120) {
    return refuse(back, 'admin.grade.invalid.name');
  }
  const minimum = amountOf(form, 'minimum', currency);
  const maximum = amountOf(form, 'maximum', currency);
  if (minimum === undefined || maximum === undefined) {
    return refuse(back, 'admin.paySetup.amountInvalid');
  }
  if (maximum < minimum) return refuse(back, 'admin.grade.invalid.range');
  return finish(
    await apiSend('POST', '/compensation/grades', {
      code: codeOf(en),
      name: { en, ar },
      range: {
        minimum: money(minimum, currency),
        midpoint: money((minimum + maximum) / 2n, currency),
        maximum: money(maximum, currency),
      },
      effectiveFrom: text(form, 'effectiveFrom'),
    }),
    back,
    'admin.result.gradeAdded',
  );
};

export const defineGradeStep = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const currency = text(form, 'currencyCode');
  if (!isCurrencyCode(currency)) return refuse(back, 'admin.paySetup.currencyInvalid');
  const stepNumber = Number.parseInt(text(form, 'stepNumber'), 10);
  if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 99) {
    return refuse(back, 'admin.grade.invalid.step');
  }
  const amount = amountOf(form, 'amount', currency);
  if (amount === undefined) return refuse(back, 'admin.paySetup.amountInvalid');
  return finish(
    await apiSend('POST', '/compensation/steps', {
      payGradeId: text(form, 'payGradeId'),
      stepNumber,
      amount: money(amount, currency),
      effectiveFrom: text(form, 'effectiveFrom'),
    }),
    back,
    'admin.result.gradeStepAdded',
  );
};
