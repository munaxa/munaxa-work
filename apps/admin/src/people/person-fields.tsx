import type { ReactNode } from 'react';

import { BilingualInput, FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

/**
 * The fields of a new person's record, shared by "Add a person" and step 1 of "New employee".
 *
 * Legal name in both languages (the API requires both), the company's own reference number, and
 * optionally a national identifier, nationality and work contact details, each sent to its own API
 * operation after the person exists.
 */
export const IdentityFields = ({
  t,
  language,
  hiring = false,
}: {
  readonly t: Translate;
  readonly language: Language;
  /**
   * Step 1 of "New employee" (owner test, 9 Dec 2026): the national ID is required, and the person
   * number is not asked for. It is the person's own record number, given automatically; the number
   * the employee is known and signs in by is the employee number on the next step.
   */
  readonly hiring?: boolean;
}): ReactNode => (
  <>
    <BilingualInput name="legalName" label={t('admin.people.legalName')} language={language} />
    <BilingualInput
      name="preferredName"
      label={t('admin.people.preferredName')}
      language={language}
      required={false}
    />
    <FieldRow>
      {hiring ? null : (
        <TextInput
          name="personNumber"
          label={t('admin.people.personNumber')}
          hint={t('admin.people.personNumberHint')}
          required
        />
      )}
      <TextInput name="dateOfBirth" type="date" label={t('admin.people.dateOfBirth')} />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="nationalId"
        label={t('admin.people.nationalId')}
        hint={t('admin.people.nationalIdHint')}
        inputMode="numeric"
        dir="ltr"
        required={hiring}
      />
      <TextInput
        name="issuingCountry"
        label={t('admin.people.issuingCountry')}
        defaultValue="JO"
        maxLength={2}
        dir="ltr"
      />
    </FieldRow>
  </>
);

/** Countries a Jordanian company most often employs from, its own first. ISO 3166 codes. */
export const NATIONALITIES = [
  'JO',
  'PS',
  'SY',
  'IQ',
  'EG',
  'LB',
  'SA',
  'AE',
  'KW',
  'QA',
  'BH',
  'OM',
  'YE',
  'SD',
  'IN',
  'PK',
  'BD',
  'LK',
  'PH',
  'US',
  'GB',
] as const;

/** The person's nationality, named in the reader's language by the browser's own country names. */
export const NationalityField = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const names = new Intl.DisplayNames([language], { type: 'region' });
  return (
    <SelectInput
      name="nationality"
      label={t('admin.hire.nationality')}
      choices={NATIONALITIES.map((code) => ({ value: code, label: names.of(code) ?? code }))}
      placeholder={t('admin.form.optional')}
      defaultValue="JO"
    />
  );
};

export const ContactFields = ({ t }: { readonly t: Translate }): ReactNode => (
  <FieldRow>
    <TextInput name="workEmail" type="email" label={t('admin.people.workEmail')} dir="ltr" />
    <TextInput
      name="mobile"
      type="tel"
      label={t('admin.people.mobile')}
      hint={t('admin.people.mobileHint')}
      dir="ltr"
    />
  </FieldRow>
);
