import type { ReactNode } from 'react';
import type { CompensationComponentView, CompensationPlanView } from '@work/compensation/contracts';

import { payBasis } from '../compensation/setup-forms';
import { CheckboxInput, FieldRow, FormCard, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { hireFinish } from './actions';

/** What step 3 knows about the job it finishes. */
export interface FinishFacts {
  readonly personId: string;
  readonly employmentId: string;
  readonly startDate: string | undefined;
  readonly personName: string | undefined;
  readonly email: string | undefined;
  readonly plans: readonly CompensationPlanView[];
  readonly components: readonly CompensationComponentView[];
  /** May record a salary: holds `compensation.manage`. */
  readonly canPay: boolean;
  /** May give a login and the job has none yet. */
  readonly canLogin: boolean;
}

const SalaryFields = ({
  t,
  language,
  facts,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly facts: FinishFacts;
}): ReactNode => {
  if (!facts.canPay) return null;
  const { plan, basic } = payBasis(facts.plans, facts.components);
  if (plan === undefined || basic === undefined) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('admin.hire.payNotSetUp')}{' '}
        <a className="underline underline-offset-4" href={`/compensation?lang=${language}`}>
          {t('admin.hire.payNotSetUpLink')}
        </a>
      </p>
    );
  }
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">{t('admin.salary.title')}</legend>
      <input type="hidden" name="componentId" value={basic.componentId} />
      <input type="hidden" name="currencyCode" value={plan.defaultCurrencyCode} />
      <FieldRow>
        <TextInput
          name="amount"
          label={`${t('admin.salary.amount')} (${plan.defaultCurrencyCode})`}
          hint={t('admin.hire.salaryHint')}
          inputMode="decimal"
          dir="ltr"
        />
        <TextInput
          name="salaryFrom"
          type="date"
          label={t('admin.salary.from')}
          {...(facts.startDate === undefined ? {} : { defaultValue: facts.startDate })}
        />
      </FieldRow>
    </fieldset>
  );
};

const LoginFields = ({
  t,
  language,
  facts,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly facts: FinishFacts;
}): ReactNode =>
  facts.canLogin ? (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">{t('admin.login.title')}</legend>
      <SelectInput
        name="login"
        label={t('admin.hire.loginNow')}
        choices={[
          { value: 'yes', label: t('admin.hire.loginYes') },
          { value: 'no', label: t('admin.hire.loginLater') },
        ]}
        defaultValue="yes"
        required
      />
      <FieldRow>
        <TextInput
          name="email"
          type="email"
          label={t('admin.login.email')}
          hint={t('admin.hire.emailHint')}
          dir="ltr"
          {...(facts.email === undefined ? {} : { defaultValue: facts.email })}
        />
        <SelectInput
          name="locale"
          label={t('admin.login.locale')}
          choices={[
            { value: 'ar', label: t('admin.login.localeAr') },
            { value: 'en', label: t('admin.login.localeEn') },
          ]}
          defaultValue={language}
          required
        />
      </FieldRow>
      {facts.personName === undefined ? null : (
        <input type="hidden" name="displayName" value={facts.personName} />
      )}
      <CheckboxInput name="noEmail" label={t('admin.login.noEmailChoice')} />
      <p className="text-xs text-muted-foreground">{t('admin.hire.noEmailHint')}</p>
    </fieldset>
  ) : null;

/** Step 3: the salary and the login, in one form, both optional. */
export const FinishForm = ({
  t,
  language,
  facts,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly facts: FinishFacts;
  readonly back: string;
}): ReactNode => (
  <FormCard
    title={t('admin.hire.step.finish')}
    description={t('admin.hire.finishLead')}
    action={hireFinish}
    back={back}
    submitLabel={t('admin.hire.finishSubmit')}
  >
    <input type="hidden" name="lang" value={language} />
    <input type="hidden" name="personId" value={facts.personId} />
    <input type="hidden" name="employmentId" value={facts.employmentId} />
    <SalaryFields t={t} language={language} facts={facts} />
    <LoginFields t={t} language={language} facts={facts} />
  </FormCard>
);
