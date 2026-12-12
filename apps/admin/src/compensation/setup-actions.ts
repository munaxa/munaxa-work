'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';
import { exponentOf, isCurrencyCode, minorUnits } from '../payroll/currency';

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
    }),
    backOf(form),
    'admin.result.salaryAssigned',
  );
};

/** The payroll treatments an allowance may take on this screen (Jordan pack classes, ADR-0100). */
export const ALLOWANCE_TREATMENTS = ['jo.fixed_allowance', 'jo.site_allowance'] as const;

const ALLOWANCE_CODE = /^[a-z][a-z0-9_-]{1,39}$/;

/**
 * "Add an allowance" (owner, 12 Dec 2026): a monthly fixed allowance such as a site allowance,
 * published at once so a salary can be given in it. Its treatment decides tax and Social Security.
 */
export const defineAllowance = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const code = text(form, 'code').trim().toLowerCase();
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
