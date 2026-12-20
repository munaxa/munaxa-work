'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, bilingual, optionalText, segment, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';
import { exponentOf, isCurrencyCode, minorUnits } from '../payroll/currency';

import { ALLOWANCE_TREATMENTS } from './allowance-treatments';

/**
 * Pay setup for a new company (new-customer walkthrough E16, 2 Dec 2026). Before these, Compensation
 * had no way in the app to add a plan, a component or a salary, so no payroll could ever be
 * calculated. Each call is Compensation's own command behind its own permission; it refuses a
 * duplicate code, a self-approval and an unpublished plan whatever this screen sends.
 */

interface PlanDefined {
  readonly compensationPlanId?: string;
}

interface ComponentDefined {
  readonly componentId?: string;
}

/** Whether every step so far answered; the first refusal is what the person is shown. */
const failed = (outcome: WriteOutcome<unknown>): boolean => outcome.kind !== 'ok';

/** The plan the company's pay follows, applied to everyone, with one approval per pay change. */
const setUpPlan = async (currencyCode: string): Promise<WriteOutcome<unknown>> => {
  const plan = await apiSend<PlanDefined>('POST', '/compensation/plans', {
    code: 'standard',
    name: { en: 'Standard pay', ar: 'الأجر القياسي' },
    defaultCurrencyCode: currencyCode,
    defaultCurrencyExponent: exponentOf(currencyCode),
    // A pay change is approved by somebody other than the person who entered it (segregation of
    // duties): the payroll approver approves it on this screen.
    approvalRequired: true,
    approvalsRequired: 1,
  });
  const planId = plan.kind === 'ok' ? plan.value?.compensationPlanId : undefined;
  if (planId === undefined) return plan;
  const published = await apiSend('POST', `/compensation/plans/${planId}/publication`, {
    expectedVersion: 1,
  });
  if (failed(published)) return published;
  return apiSend('POST', `/compensation/plans/${planId}/assignments`, {
    scope: 'tenant',
    effectiveFrom: '2020-01-01',
  });
};

/** The basic monthly salary every employee's pay starts from. */
const setUpBasic = async (): Promise<WriteOutcome<unknown>> => {
  const component = await apiSend<ComponentDefined>('POST', '/compensation/components', {
    code: 'basic',
    name: { en: 'Basic salary', ar: 'الراتب الأساسي' },
    kind: 'base',
    calculationBasis: 'fixed_amount',
    roundingMode: 'half-up',
    payrollTreatmentCode: 'ordinary',
  });
  const componentId = component.kind === 'ok' ? component.value?.componentId : undefined;
  if (componentId === undefined) return component;
  return apiSend('POST', `/compensation/components/${componentId}/publication`, {
    expectedVersion: 1,
  });
};

/** "Set up pay": the standard plan and the basic salary, published, in the chosen currency. */
export const setUpPay = async (form: FormData): Promise<void> => {
  const currencyCode = text(form, 'currencyCode');
  if (!isCurrencyCode(currencyCode)) return refuse(backOf(form), 'admin.paySetup.currencyInvalid');
  const needsPlan = text(form, 'needsPlan') === 'yes';
  const needsBasic = text(form, 'needsBasic') === 'yes';
  if (needsPlan) {
    const plan = await setUpPlan(currencyCode);
    if (failed(plan)) return finish(plan, backOf(form), 'admin.result.paySetUp');
  }
  const basic: WriteOutcome<unknown> = needsBasic
    ? await setUpBasic()
    : { kind: 'ok', value: undefined };
  return finish(basic, backOf(form), 'admin.result.paySetUp');
};

/** A monthly basic salary for one job, sent for approval when the plan asks for one. */
export const assignSalary = async (form: FormData): Promise<void> => {
  const currencyCode = text(form, 'currencyCode');
  if (!isCurrencyCode(currencyCode)) return refuse(backOf(form), 'admin.paySetup.currencyInvalid');
  const amountMinor = minorUnits(text(form, 'amount').replace(/,/g, ''), currencyCode);
  if (amountMinor === undefined) return refuse(backOf(form), 'admin.paySetup.amountInvalid');
  return finish(
    await apiSend('POST', '/compensation/recurring', {
      employmentId: text(form, 'employmentId'),
      componentId: text(form, 'componentId'),
      amount: { amountMinor, currencyCode, currencyExponent: exponentOf(currencyCode) },
      effectiveFrom: text(form, 'effectiveFrom'),
      // Owner test 20 Dec 2026: a salary may be given in a grade; Compensation refuses an amount
      // outside the grade's range.
      ...(optionalText(form, 'payGradeId') === undefined
        ? {}
        : { payGradeId: optionalText(form, 'payGradeId') }),
    }),
    backOf(form),
    'admin.result.salaryAssigned',
  );
};

/** The server's code shape: lower-case letters, digits and hyphens, not ending in a hyphen. */
const REASONS = new Set(['merit', 'promotion', 'correction', 'market', 'cost-of-living']);

/** "Add an adjustment" (owner test 17 Dec 2026): a new amount from a date, with why. */
export const recordAdjustment = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const currencyCode = text(form, 'currencyCode');
  if (!isCurrencyCode(currencyCode)) return refuse(back, 'admin.paySetup.currencyInvalid');
  const amountMinor = minorUnits(text(form, 'amount').replace(/,/g, ''), currencyCode);
  if (amountMinor === undefined) return refuse(back, 'admin.paySetup.amountInvalid');
  const reason = text(form, 'reason');
  if (!REASONS.has(reason)) return refuse(back, 'admin.adjustment.invalid.reason');
  const note = text(form, 'note').trim();
  if (note === '' || note.length > 1024) return refuse(back, 'admin.adjustment.invalid.note');
  return finish(
    await apiSend('POST', '/compensation/adjustments', {
      employmentId: text(form, 'employmentId'),
      componentId: text(form, 'componentId'),
      adjustmentType: reason,
      newAmount: { amountMinor, currencyCode, currencyExponent: exponentOf(currencyCode) },
      effectiveFrom: text(form, 'effectiveFrom'),
      reasonCode: reason,
      note,
    }),
    back,
    'admin.result.adjustmentRecorded',
  );
};

const ALLOWANCE_CODE = /^[a-z][a-z0-9-]{0,38}[a-z0-9]$/;

/**
 * "Add an allowance" (owner, 12 Dec 2026): a monthly fixed allowance such as a site allowance,
 * published at once so a salary can be given in it. Its treatment decides tax and Social Security.
 */
export const defineAllowance = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  // Spaces and underscores become hyphens, the one joiner the server takes (owner test 17 Dec).
  const code = text(form, 'code')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/gu, '-');
  const en = text(form, 'nameEn').trim();
  const ar = text(form, 'nameAr').trim();
  const treatment = text(form, 'treatment');
  if (!ALLOWANCE_CODE.test(code)) return refuse(back, 'admin.allowance.invalid.code');
  if (en === '' || ar === '') return refuse(back, 'admin.allowance.invalid.name');
  if (!(ALLOWANCE_TREATMENTS as readonly string[]).includes(treatment)) {
    return refuse(back, 'admin.allowance.invalid.treatment');
  }
  const component = await apiSend<ComponentDefined>('POST', '/compensation/components', {
    code,
    name: { en, ar },
    kind: 'allowance',
    calculationBasis: 'fixed_amount',
    roundingMode: 'half-up',
    payrollTreatmentCode: treatment,
  });
  const componentId = component.kind === 'ok' ? component.value?.componentId : undefined;
  if (componentId === undefined) return finish(component, back, 'admin.result.allowanceDefined');
  return finish(
    await apiSend('POST', `/compensation/components/${componentId}/publication`, {
      expectedVersion: 1,
    }),
    back,
    'admin.result.allowanceDefined',
  );
};

const TREATMENT = /^[a-z0-9]([a-z0-9._-]{0,62}[a-z0-9])?$/u;

/** "Change" on a pay item (owner test 17 Dec 2026): its name, and its treatment where offered. */
export const amendComponent = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const name = bilingual(form, 'name');
  if (name.en.trim() === '' || name.ar.trim() === '') {
    return refuse(back, 'admin.allowance.invalid.name');
  }
  const treatment = optionalText(form, 'treatment');
  if (treatment !== undefined && !TREATMENT.test(treatment)) {
    return refuse(back, 'admin.allowance.invalid.treatment');
  }
  return finish(
    await apiSend('PATCH', `/compensation/components/${segment(form, 'componentId')}`, {
      expectedVersion: Number(text(form, 'expectedVersion')),
      name: { en: name.en.trim(), ar: name.ar.trim() },
      ...(treatment === undefined ? {} : { payrollTreatmentCode: treatment }),
    }),
    back,
    'admin.result.payItemChanged',
  );
};

/** "Change" on a plan's name (owner test 17 Dec 2026). */
export const renamePlan = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const name = bilingual(form, 'name');
  if (name.en.trim() === '' || name.ar.trim() === '') {
    return refuse(back, 'admin.allowance.invalid.name');
  }
  return finish(
    await apiSend('PATCH', `/compensation/plans/${segment(form, 'compensationPlanId')}`, {
      expectedVersion: Number(text(form, 'expectedVersion')),
      name: { en: name.en.trim(), ar: name.ar.trim() },
    }),
    back,
    'admin.result.planChanged',
  );
};

/** What a new pay item is, as the "Add a pay item" panel offers it: how often, and its law class. */
const PAY_ITEM_KINDS: Readonly<Record<string, 'allowance' | 'one_time'>> = {
  'jo.fixed_allowance': 'allowance',
  'jo.site_allowance': 'allowance',
  'jo.variable_bonus': 'one_time',
  'jo.annual_grant': 'one_time',
};

/** An internal code made from the English name; people never see it (owner test 20 Dec 2026). */
const codeFromName = (name: string): string => {
  const stem = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 30)
    .replace(/-+$/u, '');
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${/^[a-z]/u.test(stem) ? stem : `item-${stem}`}-${suffix}`.replace(/-+/gu, '-');
};

/**
 * "+ Add a pay item" on Settings › Pay › Pay items (owner test 20 Dec 2026: "I can edit but not
 * add"): a monthly allowance or a one-off payment, with how tax and Social Security treat it,
 * published at once so it can be given to people.
 */
export const definePayItem = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const en = text(form, 'nameEn').trim();
  const ar = text(form, 'nameAr').trim();
  const treatment = text(form, 'treatment');
  if (en === '' || ar === '') return refuse(back, 'admin.allowance.invalid.name');
  const kind = PAY_ITEM_KINDS[treatment];
  if (kind === undefined) return refuse(back, 'admin.allowance.invalid.treatment');
  const component = await apiSend<ComponentDefined>('POST', '/compensation/components', {
    code: codeFromName(en),
    name: { en, ar },
    kind,
    calculationBasis: 'fixed_amount',
    roundingMode: 'half-up',
    payrollTreatmentCode: treatment,
  });
  const componentId = component.kind === 'ok' ? component.value?.componentId : undefined;
  if (componentId === undefined) return finish(component, back, 'admin.result.payItemAdded');
  return finish(
    await apiSend('POST', `/compensation/components/${componentId}/publication`, {
      expectedVersion: 1,
    }),
    back,
    'admin.result.payItemAdded',
  );
};
