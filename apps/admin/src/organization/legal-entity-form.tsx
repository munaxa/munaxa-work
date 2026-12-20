import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';

import { BilingualInput, FieldRow, FormCard, SelectInput, TextInput } from '../shell/form-kit';
import type { RegistrationOptions } from '../shell/choices';
import type { Language, Translate } from '../shell/locale';
import { today } from '../shell/page-context';

import { allowLegalRegistration, registerLegalEntity } from './actions';

/** The company registration step of the set-up screen (owner test 20 Dec 2026, item 14). */

interface FormProps {
  readonly t: Translate;
  readonly back: string;
}

const CountryFields = ({ t }: { readonly t: Translate }): ReactNode => (
  <FieldRow>
    <TextInput
      name="countryCode"
      label={t('admin.org.country')}
      required
      defaultValue="JO"
      maxLength={2}
      dir="ltr"
    />
    <TextInput
      name="currencyCode"
      label={t('admin.org.currency')}
      required
      defaultValue="JOD"
      maxLength={3}
      dir="ltr"
    />
  </FieldRow>
);

const NoRegistrationUnit = ({ t }: Pick<FormProps, 't'>): ReactNode => (
  <Card className="flex flex-col gap-2 p-6">
    <h2 className="text-lg font-semibold">{t('admin.org.registration')}</h2>
    <p className="text-sm text-muted-foreground">{t('admin.org.registrationNoUnit')}</p>
  </Card>
);

// No unit's level can hold a registration yet: offer to allow it on the top level, in the same
// step, instead of a form that can only fail.
const AllowRegistration = ({
  t,
  back,
  allowable,
}: FormProps & {
  readonly allowable: NonNullable<RegistrationOptions['allowable']>;
}): ReactNode => (
  <FormCard
    title={t('admin.org.registration')}
    description={t('admin.org.registrationAllow').replace('{level}', allowable.name)}
    action={allowLegalRegistration}
    back={back}
    submitLabel={t('admin.org.registrationAllowButton').replace('{level}', allowable.name)}
  >
    <input type="hidden" name="unitTypeId" value={allowable.id} />
    <input type="hidden" name="expectedVersion" value={String(allowable.version)} />
  </FormCard>
);

export const LegalEntityForm = ({
  t,
  back,
  language,
  options,
}: FormProps & {
  readonly language: Language;
  readonly options: RegistrationOptions;
}): ReactNode => {
  if (options.units.length === 0) {
    return options.allowable === undefined ? (
      <NoRegistrationUnit t={t} />
    ) : (
      <AllowRegistration t={t} back={back} allowable={options.allowable} />
    );
  }
  return (
    <FormCard
      title={t('admin.org.registration')}
      description={t('admin.org.registrationLead')}
      action={registerLegalEntity}
      back={back}
      submitLabel={t('admin.org.register')}
    >
      <SelectInput
        name="unitId"
        label={t('admin.org.registeredUnit')}
        choices={[...options.units]}
        required
        defaultValue={options.units[0]?.value ?? ''}
      />
      <BilingualInput
        name="registeredName"
        label={t('admin.org.registeredName')}
        language={language}
      />
      <FieldRow>
        <TextInput
          name="registrationNumber"
          label={t('admin.org.registrationNumber')}
          required
          dir="ltr"
        />
        <TextInput name="taxIdentifier" label={t('admin.org.taxIdentifier')} dir="ltr" />
      </FieldRow>
      <CountryFields t={t} />
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.form.effectiveFrom')}
        required
        defaultValue={today()}
      />
    </FormCard>
  );
};
