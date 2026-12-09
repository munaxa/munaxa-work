import type { ReactNode } from 'react';

import { CheckboxInput, FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';

import { SSC_CATEGORIES, type JordanProfile } from './statutory';
import { MAX_WAGE_ROWS, dinarsOf } from './statutory-form-data';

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
    <YearWageRows t={t} profile={profile} />
    <TextInput
      name="carUseSscAmount"
      label={t('admin.statutory.carUse')}
      hint={t('admin.statutory.carUseHint')}
      inputMode="decimal"
      dir="ltr"
      {...optionalValue(dinarsOf(profile.ssc.carUseSscAmountMinor))}
    />
    <CheckboxInput
      name="insuredBefore20100501"
      label={t('admin.statutory.insuredBefore2010')}
      defaultChecked={profile.ssc.insuredBefore20100501 === true}
    />
    <CheckboxInput
      name="grandfathered2009Ceiling"
      label={t('admin.statutory.grandfathered')}
      defaultChecked={profile.ssc.grandfathered2009Ceiling === true}
    />
  </Group>
);

/**
 * The empty row, or, for a profile saved before 9 Dec 2026 with an undated wage, that wage offered
 * as 2026's: the field was added on 30 Nov 2026, so every such figure was the 2026 wage (security
 * review L-3). Payroll ignores the undated figure until it is saved here with its year.
 */
const legacyRow = (
  profile: JordanProfile,
): { readonly year: number; readonly wageMinor: string } | undefined => {
  const legacy = profile.ssc.reportedContributionWageMinor;
  const has2026 = profile.ssc.contributionWages?.some((entry) => entry.year === 2026) === true;
  return legacy === undefined || has2026 ? undefined : { year: 2026, wageMinor: legacy };
};

/**
 * The wage reported to Social Security, one row per year (Coverage Bylaw Art. 14): every recorded
 * year, then one empty row for the next. A figure is used only for its own year.
 */
const YearWageRows = ({
  t,
  profile,
}: {
  readonly t: Translate;
  readonly profile: JordanProfile;
}): ReactNode => {
  const recorded = [...(profile.ssc.contributionWages ?? [])].sort((a, b) => b.year - a.year);
  const legacy = legacyRow(profile);
  const rows = [...recorded, ...(legacy === undefined ? [] : [legacy]), undefined].slice(
    0,
    MAX_WAGE_ROWS,
  );
  return (
    <>
      <p className="text-sm text-muted-foreground">{t('admin.statutory.yearWagesLead')}</p>
      <input type="hidden" name="sscWageRows" value={String(rows.length)} />
      {rows.map((entry, index) => (
        <FieldRow key={entry?.year ?? 'new'}>
          <TextInput
            name={`sscWageYear${index + 1}`}
            label={t('admin.statutory.yearWageYear')}
            inputMode="numeric"
            dir="ltr"
            {...optionalValue(entry === undefined ? undefined : String(entry.year))}
          />
          <TextInput
            name={`sscWage${index + 1}`}
            label={t('admin.statutory.yearWageAmount')}
            inputMode="decimal"
            dir="ltr"
            {...optionalValue(dinarsOf(entry?.wageMinor))}
          />
        </FieldRow>
      ))}
    </>
  );
};
