import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { createPerson } from '../../../people/actions';
import type { Language, Translate } from '../../../shell/locale';
import { FormPage } from '../../../shell/form-page';
import {
  BilingualInput,
  CheckboxInput,
  FieldRow,
  FormCard,
  ReadOnlyNote,
  TextInput,
} from '../../../shell/form-kit';
import { pageContext, today, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Add a person' };

/**
 * Adding a person (C-2): the one form an HR officer fills in for a new joiner's identity record.
 *
 * Legal name in both languages (the API requires both), the company's own reference number, and
 * optionally a national identifier and work contact details, each sent to its own API operation
 * after the person exists. A possible duplicate is refused by the API with a 409; ticking
 * "create anyway" sends the explicit acknowledgement the API asks for, never a silent default.
 *
 * Once added, the person is a draft; the People screen activates them and gives them a job.
 */
interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const IdentityFields = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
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
      <TextInput
        name="personNumber"
        label={t('admin.people.personNumber')}
        hint={t('admin.people.personNumberHint')}
        required
      />
      <TextInput name="dateOfBirth" type="date" label={t('admin.people.dateOfBirth')} />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="nationalId"
        label={t('admin.people.nationalId')}
        hint={t('admin.people.nationalIdHint')}
        inputMode="numeric"
        dir="ltr"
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

const ContactFields = ({ t }: { readonly t: Translate }): ReactNode => (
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

const NewPersonPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const { language, t, flash, profile, back } = await pageContext('/people/new', searchParams);

  return (
    <FormPage
      language={language}
      backHref={`/people?lang=${language}`}
      backLabel={t('admin.people.back')}
      title={t('admin.people.add')}
      lead={t('admin.people.addLead')}
      flash={flash}
    >
      {holds(profile, 'people.person.manage') ? (
        <FormCard
          title={t('admin.people.identity')}
          action={createPerson}
          back={back}
          submitLabel={t('admin.people.addSubmit')}
        >
          <input type="hidden" name="next" value={`/people?lang=${language}`} />
          <IdentityFields t={t} language={language} />
          <ContactFields t={t} />
          <TextInput
            name="effectiveFrom"
            type="date"
            label={t('admin.form.effectiveFrom')}
            defaultValue={today()}
          />
          <CheckboxInput
            name="acknowledgedDuplicates"
            label={t('admin.people.acknowledgeDuplicates')}
          />
        </FormCard>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default NewPersonPage;
