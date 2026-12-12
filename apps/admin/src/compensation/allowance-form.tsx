import type { ReactNode } from 'react';
import type { CompensationComponentView, CompensationPlanView } from '@work/compensation/contracts';

import { FieldRow, FormCard, SelectInput, TextInput } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { ALLOWANCE_TREATMENTS } from './allowance-treatments';
import { defineAllowance } from './setup-actions';

type Translate = (key: string) => string;

const COMPONENT_MANAGE = 'compensation.component.manage';

const published = (status: string): boolean => status === 'published' || status === 'active';

/** The fixed monthly pay elements a salary line may be given in: the basic first, then allowances. */
export const salaryElements = (
  components: readonly CompensationComponentView[],
): readonly CompensationComponentView[] =>
  components
    .filter(
      (one) =>
        (one.kind === 'base' || one.kind === 'allowance') &&
        one.calculationBasis === 'fixed_amount' &&
        published(one.status),
    )
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'base' ? -1 : 1));

/**
 * "Add an allowance" (owner, 12 Dec 2026): a named monthly allowance and how Jordan law treats it,
 * for example a site allowance that is taxed but kept outside Social Security (ADR-0100). Shown
 * once the company's pay plan exists, to somebody who may define pay elements.
 */
export const AllowanceForm = ({
  t,
  language,
  plans,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly plans: readonly CompensationPlanView[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  if (!plans.some((one) => published(one.status)) || !holds(profile, COMPONENT_MANAGE)) return null;
  return (
    <FormCard
      title={t('admin.allowance.title')}
      description={t('admin.allowance.lead')}
      action={defineAllowance}
      back={`/compensation?lang=${language}`}
      submitLabel={t('admin.allowance.submit')}
    >
      <FieldRow>
        <TextInput name="nameEn" label={t('admin.allowance.nameEn')} dir="ltr" required />
        <TextInput name="nameAr" label={t('admin.allowance.nameAr')} dir="rtl" required />
      </FieldRow>
      <FieldRow>
        <TextInput
          name="code"
          label={t('admin.allowance.code')}
          hint={t('admin.allowance.codeHint')}
          dir="ltr"
          required
        />
        <SelectInput
          name="treatment"
          label={t('admin.allowance.treatment')}
          choices={ALLOWANCE_TREATMENTS.map((value) => ({
            value,
            label: t(`admin.allowance.treatments.${value.replace('.', '_')}`),
          }))}
          required
        />
      </FieldRow>
    </FormCard>
  );
};
