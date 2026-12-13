import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { loadLetters } from '../../../letters/api';
import { issueNewLetter } from '../../../letters/letter-actions';
import { textIn } from '../../../letters/locale';
import { employmentChoices } from '../../../shell/choices';
import { FieldRow, FormCard, ReadOnlyNote, SelectInput, TextInput } from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';
import type { Language, Translate } from '../../../shell/locale';

export const metadata: Metadata = { title: 'Issue a letter' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/** HR issues a letter for an employee from the admin site (owner, 13 Dec 2026). */
const IssueLetterPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/letters/issue', searchParams);
  const { language, t, profile, back } = context;
  const allowed = holds(profile, 'letter.request') && holds(profile, 'letter.issue');
  const [letters, employees] = allowed
    ? await Promise.all([loadLetters(), employmentChoices(language, { inForceOnly: true })])
    : [undefined, []];
  const types = typeChoices(letters, language);

  return (
    <FormPage
      language={language}
      backHref={`/letters?lang=${language}`}
      backLabel={t('admin.letters.back')}
      title={t('admin.letters.issueTitle')}
      lead={t('admin.letters.issueLead')}
      flash={context.flash}
    >
      {allowed ? (
        <FormCard
          title={t('admin.letters.details')}
          action={issueNewLetter}
          back={back}
          submitLabel={t('admin.letters.issueSubmit')}
        >
          <input type="hidden" name="lang" value={language} />
          <FieldRow>
            <SelectInput
              name="employmentId"
              label={t('admin.letters.column.employee')}
              choices={employees}
              placeholder={t('admin.bonus.chooseEmployee')}
              required
            />
            <SelectInput
              name="letterTemplateId"
              label={t('admin.letters.column.letter')}
              choices={types}
              required
            />
          </FieldRow>
          <LocaleAndAddressee t={t} language={language} />
          <TextInput name="purpose" label={t('admin.letters.column.purpose')} />
        </FormCard>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

const LocaleAndAddressee = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <FieldRow>
    <SelectInput
      name="locale"
      label={t('admin.letters.field.locale')}
      choices={[
        { value: 'en', label: 'English' },
        { value: 'ar', label: 'العربية' },
      ]}
      defaultValue={language}
      required
    />
    <TextInput name="addressee" label={t('admin.letters.column.addressee')} />
  </FieldRow>
);

/** Letter types HR can issue now: active, with a published version. */
const typeChoices = (
  letters: Awaited<ReturnType<typeof loadLetters>> | undefined,
  language: Language,
): readonly { readonly value: string; readonly label: string }[] =>
  (letters?.templates ?? [])
    .filter(
      (one) =>
        one.active &&
        (letters?.versionsByTemplate.get(one.letterTemplateId) ?? []).some(
          (version) => version.status === 'published',
        ),
    )
    .map((one) => ({ value: one.letterTemplateId, label: textIn(one.name, language) }));

export default IssueLetterPage;
