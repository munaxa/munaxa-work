import type { ReactNode } from 'react';
import type { CompensationComponentView, CompensationPlanView } from '@work/compensation/contracts';

import {
  FieldRow,
  FormCard,
  SelectInput,
  TextAreaInput,
  TextInput,
  type Choice,
} from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';
import { SearchSelectInput } from '../shell/search-select';

import { AllowanceForm, salaryElements } from './allowance-form';
import { assignSalary, recordAdjustment, setUpPay } from './setup-actions';

type Translate = (key: string) => string;

/** The currencies a company's pay can be set up in, its own first. */
export const PAY_CURRENCIES = [
  'JOD',
  'USD',
  'EUR',
  'SAR',
  'AED',
  'KWD',
  'QAR',
  'BHD',
  'OMR',
  'EGP',
];

const PLAN_MANAGE = 'compensation.plan.manage';
const COMPONENT_MANAGE = 'compensation.component.manage';
const SALARY_MANAGE = 'compensation.manage';

const published = (status: string): boolean => status === 'published' || status === 'active';

/** The published plan and basic salary component this company's salaries follow, if set up. */
export const payBasis = (
  plans: readonly CompensationPlanView[],
  components: readonly CompensationComponentView[],
): { readonly plan?: CompensationPlanView; readonly basic?: CompensationComponentView } => {
  const plan = plans.find((one) => published(one.status));
  const basic = components.find(
    (one) =>
      one.kind === 'base' && one.calculationBasis === 'fixed_amount' && published(one.status),
  );
  return { ...(plan === undefined ? {} : { plan }), ...(basic === undefined ? {} : { basic }) };
};

/**
 * "Set up pay" (new-customer walkthrough E16): the company's standard pay plan, applied to
 * everyone, and a basic monthly salary, in one step. Shown until both exist, to somebody who may
 * make them.
 */
export const PaySetupCard = ({
  t,
  language,
  plans,
  components,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly plans: readonly CompensationPlanView[];
  readonly components: readonly CompensationComponentView[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const basis = payBasis(plans, components);
  if (basis.plan !== undefined && basis.basic !== undefined) return null;
  if (!holds(profile, PLAN_MANAGE) || !holds(profile, COMPONENT_MANAGE)) return null;
  return (
    <FormCard
      title={t('admin.paySetup.title')}
      description={t('admin.paySetup.lead')}
      action={setUpPay}
      back={`/compensation?lang=${language}`}
      submitLabel={t('admin.paySetup.submit')}
    >
      <input type="hidden" name="needsPlan" value={basis.plan === undefined ? 'yes' : 'no'} />
      <input type="hidden" name="needsBasic" value={basis.basic === undefined ? 'yes' : 'no'} />
      {basis.plan === undefined ? (
        <SelectInput
          name="currencyCode"
          label={t('admin.paySetup.currency')}
          choices={PAY_CURRENCIES.map((code) => ({ value: code, label: code }))}
          defaultValue="JOD"
          required
        />
      ) : (
        <input type="hidden" name="currencyCode" value={basis.plan.defaultCurrencyCode} />
      )}
    </FormCard>
  );
};

/** "Employee", with a search box (owner test 17 Dec 2026: it said Job but listed people). */
const EmployeePicker = ({
  t,
  jobs,
}: {
  readonly t: Translate;
  readonly jobs: readonly Choice[];
}): ReactNode => (
  <SearchSelectInput
    name="employmentId"
    label={t('admin.salary.employee')}
    choices={jobs}
    required
    placeholder={t('admin.form.choose')}
    searchPlaceholder={t('admin.salary.employeeSearch')}
    empty={t('admin.salary.employeeNone')}
  />
);

/** Which pay item: the basic salary first chosen. */
const ElementSelect = ({
  label,
  language,
  elements,
  basicId,
}: {
  readonly label: string;
  readonly language: string;
  readonly elements: readonly CompensationComponentView[];
  readonly basicId: string;
}): ReactNode => (
  <SelectInput
    name="componentId"
    label={label}
    choices={elements.map((one) => ({
      value: one.componentId,
      label: language === 'ar' ? one.name.ar : one.name.en,
    }))}
    defaultValue={basicId}
    required
  />
);

/** A basic monthly salary for one job (E16). It waits for the payroll approver when the plan asks. */
export const SalaryForm = ({
  t,
  language,
  plans,
  components,
  jobs,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly plans: readonly CompensationPlanView[];
  readonly components: readonly CompensationComponentView[];
  readonly jobs: readonly Choice[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const { plan, basic } = payBasis(plans, components);
  if (plan === undefined || basic === undefined || !holds(profile, SALARY_MANAGE)) return null;
  const elements = salaryElements(components);
  return (
    <FormCard
      title={t('admin.salary.title')}
      description={t('admin.salary.lead')}
      action={assignSalary}
      back={`/compensation?view=salaries&lang=${language}`}
      submitLabel={t('admin.salary.submit')}
    >
      {elements.length > 1 ? (
        <ElementSelect
          label={t('admin.salary.element')}
          {...{ language, elements }}
          basicId={basic.componentId}
        />
      ) : (
        <input type="hidden" name="componentId" value={basic.componentId} />
      )}
      <input type="hidden" name="currencyCode" value={plan.defaultCurrencyCode} />
      <EmployeePicker t={t} jobs={jobs} />
      <FieldRow>
        <TextInput
          name="amount"
          label={`${t('admin.salary.amount')} (${plan.defaultCurrencyCode})`}
          inputMode="decimal"
          dir="ltr"
          required
        />
        <TextInput name="effectiveFrom" type="date" label={t('admin.salary.from')} required />
      </FieldRow>
    </FormCard>
  );
};

export const ADJUSTMENT_REASONS = [
  'merit',
  'promotion',
  'correction',
  'market',
  'cost-of-living',
] as const;

const ReasonSelect = ({ t }: { readonly t: Translate }): ReactNode => (
  <SelectInput
    name="reason"
    label={t('admin.adjustment.reason')}
    choices={ADJUSTMENT_REASONS.map((reason) => ({
      value: reason,
      label: t(`admin.adjustment.reasons.${reason}`),
    }))}
    required
    placeholder={t('admin.form.choose')}
  />
);

/**
 * "Add an adjustment" (owner test 17 Dec 2026: the Adjustments tab had no way to add one): a new
 * amount for one pay item of one employee from a date, with the reason and a note, sent for
 * approval like a salary.
 */
export const AdjustmentForm = ({
  t,
  language,
  plans,
  components,
  jobs,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly plans: readonly CompensationPlanView[];
  readonly components: readonly CompensationComponentView[];
  readonly jobs: readonly Choice[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const { plan, basic } = payBasis(plans, components);
  if (plan === undefined || basic === undefined || !holds(profile, 'compensation.adjust')) {
    return null;
  }
  const elements = salaryElements(components);
  return (
    <FormCard
      title={t('admin.adjustment.title')}
      description={t('admin.adjustment.lead')}
      action={recordAdjustment}
      back={`/compensation?view=adjustments&lang=${language}`}
      submitLabel={t('admin.adjustment.submit')}
    >
      <input type="hidden" name="currencyCode" value={plan.defaultCurrencyCode} />
      <EmployeePicker t={t} jobs={jobs} />
      <FieldRow>
        <ElementSelect
          label={t('admin.adjustment.what')}
          {...{ language, elements }}
          basicId={basic.componentId}
        />
        <ReasonSelect t={t} />
      </FieldRow>
      <FieldRow>
        <TextInput
          name="amount"
          label={`${t('admin.adjustment.newAmount')} (${plan.defaultCurrencyCode})`}
          inputMode="decimal"
          dir="ltr"
          required
        />
        <TextInput name="effectiveFrom" type="date" label={t('admin.salary.from')} required />
      </FieldRow>
      <TextAreaInput name="note" label={t('admin.adjustment.note')} required />
    </FormCard>
  );
};

/** Both pay setup cards, as the compensation screen shows them. */
export const PaySetup = (props: {
  readonly t: Translate;
  readonly language: string;
  readonly plans: readonly CompensationPlanView[];
  readonly components: readonly CompensationComponentView[];
  readonly jobs: readonly Choice[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <>
    <PaySetupCard {...props} />
    <AllowanceForm {...props} />
    <SalaryForm {...props} />
  </>
);
