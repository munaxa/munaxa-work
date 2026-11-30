import type { ReactNode } from 'react';

import { CheckboxInput, FieldRow, TextInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';

import type { JordanProfile } from './statutory';
import { Group, optionalValue } from './statutory-fields';
import { dinarsOf } from './statutory-form-data';

/** Documented costs (invoices in the beneficiary's name) and the disability exemption. */
export const CostFields = ({
  t,
  profile,
}: {
  readonly t: Translate;
  readonly profile: JordanProfile;
}): ReactNode => {
  const costs = profile.documentedCosts;
  const child = (index: number): string | undefined => dinarsOf(costs?.childrenMinor?.[index]);
  const money = (name: string, label: string, value: string | undefined): ReactNode => (
    <TextInput name={name} label={label} inputMode="decimal" dir="ltr" {...optionalValue(value)} />
  );
  return (
    <Group title={t('admin.statutory.costs')}>
      <p className="text-sm text-muted-foreground">{t('admin.statutory.costsLead')}</p>
      <FieldRow>
        {money('taxpayer', t('admin.statutory.costTaxpayer'), dinarsOf(costs?.taxpayerMinor))}
        {money('spouse', t('admin.statutory.costSpouse'), dinarsOf(costs?.spouseMinor))}
      </FieldRow>
      <FieldRow>
        {money('child1', `${t('admin.statutory.costChild')} 1`, child(0))}
        {money('child2', `${t('admin.statutory.costChild')} 2`, child(1))}
        {money('child3', `${t('admin.statutory.costChild')} 3`, child(2))}
      </FieldRow>
      <FieldRow>
        <TextInput
          name="certifiedDisabilityPersons"
          label={t('admin.statutory.disabilityPersons')}
          inputMode="numeric"
          dir="ltr"
          {...optionalValue(profile.certifiedDisabilityPersons?.toString())}
        />
      </FieldRow>
      <CheckboxInput
        name="fullyExemptDisability"
        label={t('admin.statutory.fullyExempt')}
        defaultChecked={profile.fullyExemptDisability === true}
      />
    </Group>
  );
};
