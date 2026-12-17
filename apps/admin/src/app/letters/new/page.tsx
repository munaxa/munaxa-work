import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { createLetter } from '../../../letters/letter-actions';
import { LetterFields } from '../../../letters/letter-form';
import { FormCard, ReadOnlyNote } from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'New letter' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/** HR adds a letter employees may ask for in the app (owner, 9 Dec 2026). */
const NewLetterPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/letters/new', searchParams);
  const { language, t, profile, back } = context;

  return (
    <FormPage
      language={language}
      backHref={`/letters?view=types&lang=${language}`}
      backLabel={t('admin.letters.backToTypes')}
      title={t('admin.letters.newTitle')}
      lead={t('admin.letters.newLead')}
      flash={context.flash}
    >
      {holds(profile, 'letter.template.manage') ? (
        <FormCard
          title={t('admin.letters.details')}
          action={createLetter}
          back={back}
          submitLabel={t('admin.letters.save')}
        >
          <LetterFields t={t} language={language} />
        </FormCard>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default NewLetterPage;
