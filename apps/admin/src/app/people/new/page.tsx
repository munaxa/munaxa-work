import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { createPerson } from '../../../people/actions';
import { FormPage } from '../../../shell/form-page';
import { ContactFields, IdentityFields, NationalityField } from '../../../people/person-fields';
import { CheckboxInput, FormCard, ReadOnlyNote, TextInput } from '../../../shell/form-kit';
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
          <NationalityField t={t} language={language} />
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
