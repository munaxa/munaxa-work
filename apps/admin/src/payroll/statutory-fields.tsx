import type { ReactNode } from 'react';

import { CheckboxInput, FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';

import { SSC_CATEGORIES, type JordanProfile } from './statutory';
import { dinarsOf } from './statutory-form-data';

/**
 * The three groups of the Jordan statutory profile form: income tax, documented costs and
 * disability, and Social Security. Every claim the law makes conditional on proof says so in its
 * label, because ticking it is the employer saying the proof is on file.
 */

export const choices = (
  t: Translate,
  prefix: string,
  values: readonly string[],
): { value: string; label: string }[] =>
  values.map((value) => ({ value, label: t(`${prefix}.${value}`) }));

export const Group = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactNode => (
  <fieldset className="flex flex-col gap-4 border-t border-border pt-4">
    <legend className="text-sm font-medium">{title}</legend>
    {children}
  </fieldset>
);

export const optionalValue = (value: string | undefined): { defaultValue?: string } =>
  value === undefined ? {} : { defaultValue: value };

export const TaxFields = ({
  t,
  profile,
}: {
  readonly t: Translate;
  readonly profile: JordanProfile;
}): ReactNode => (
  <Group title={t('admin.statutory.tax')}>
    <FieldRow>
      <SelectInput
        name="residency"
        label={t('admin.statutory.residency')}
        choices={choices(t, 'admin.statutory.residencyValue', ['resident', 'non_resident'])}
        defaultValue={profile.residency}
        required
      />
      <SelectInput
        name="nationality"
        label={t('admin.statutory.nationality')}
        choices={choices(t, 'admin.statutory.nationalityValue', ['jordanian', 'non_jordanian'])}
        defaultValue={profile.nationality}
        required
      />
    </FieldRow>
    <CheckboxInput
      name="familyStatusCertificateFiled"
      label={t('admin.statutory.certificate')}
      defaultChecked={profile.familyStatusCertificateFiled}
    />
    <CheckboxInput
      name="claimsDependantsExemption"
      label={t('admin.statutory.dependants')}
      defaultChecked={profile.claimsDependantsExemption}
    />
    <FieldRow>
      <TextInput
        name="dependantsSharePercent"
        label={t('admin.statutory.share')}
        hint={t('admin.statutory.shareHint')}
        inputMode="decimal"
        dir="ltr"
        {...optionalValue(
          profile.dependantsShareBasisPoints === undefined
            ? undefined
            : String(profile.dependantsShareBasisPoints / 100),
        )}
      />
    </FieldRow>
    <CheckboxInput
      name="dependantsResideInJordan"
      label={t('admin.statutory.resideInJordan')}
      defaultChecked={profile.dependantsResideInJordan === true}
    />
  </Group>
);

export const SscFields = ({
  t,
  profile,
}: {
  readonly t: Translate;
  readonly profile: JordanProfile;
}): ReactNode => (
  <Group title={t('admin.statutory.ssc')}>
    <SelectInput
      name="sscCategory"
      label={t('admin.statutory.sscCategory')}
      choices={choices(t, 'admin.statutory.sscCategoryValue', SSC_CATEGORIES)}
      defaultValue={profile.ssc.category}
      required
    />
    <CheckboxInput
      name="hazardousOccupation"
      label={t('admin.statutory.hazardous')}
      defaultChecked={profile.ssc.hazardousOccupation === true}
    />
    <TextInput
      name="reportedWage"
      label={t('admin.statutory.reportedWage')}
      hint={t('admin.statutory.reportedWageHint')}
      inputMode="decimal"
      dir="ltr"
      {...optionalValue(dinarsOf(profile.ssc.reportedContributionWageMinor))}
    />
    <CheckboxInput
      name="grandfathered2009Ceiling"
      label={t('admin.statutory.grandfathered')}
      defaultChecked={profile.ssc.grandfathered2009Ceiling === true}
    />
  </Group>
);
