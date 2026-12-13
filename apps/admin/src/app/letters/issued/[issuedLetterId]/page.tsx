import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import type {
  IssuedLetterDetailView,
  LetterTemplateVersionView,
  LetterTemplateView,
} from '@work/letters/contracts';

import { filledBody } from '../../../../letters/letter-body';
import { textIn } from '../../../../letters/locale';
import { PrintButton } from '../../../../letters/print-button';
import { apiRead } from '../../../../shell/api-request';
import { employmentNames } from '../../../../shell/choices';
import { pageContext, type SearchParameters } from '../../../../shell/page-context';
import type { Translate } from '../../../../shell/locale';

export const metadata: Metadata = { title: 'Letter' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * One issued letter, as it was issued (owner, 13 Dec 2026): opened from Letters and from the
 * employee's profile, printable, and saved as a PDF from the print dialog. The text is the letter
 * type's version the letter was issued from, filled with the values frozen at issue; nothing is
 * read again. Salary values show only to a reader the API lets see them.
 */
export default async function IssuedLetterPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly issuedLetterId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> {
  const { issuedLetterId } = await params;
  if (!UUID.test(issuedLetterId)) notFound();
  const context = await pageContext('/letters', searchParams);
  const { language, t } = context;
  const detail = await apiRead<IssuedLetterDetailView>(`/letters/issued/${issuedLetterId}`);
  if (detail === undefined) notFound();
  const letter = detail.letter;
  const [read, names] = await Promise.all([
    apiRead<TemplateRead>(`/letters/templates/${letter.letterTemplateId}`),
    employmentNames(language),
  ]);

  return (
    <div className="flex flex-col gap-4 p-8 print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <a href={`/letters?view=issued&lang=${language}`} className="text-sm text-muted-foreground">
          {t('admin.letters.backIssued')}
        </a>
        <PrintButton label={t('admin.letters.print')} />
      </div>
      <LetterArticle t={t} detail={detail} read={read} who={names.get(letter.employmentId) ?? ''} />
    </div>
  );
}

interface TemplateRead {
  readonly template: LetterTemplateView;
  readonly versions: readonly LetterTemplateVersionView[];
}

const LetterArticle = ({
  t,
  detail,
  read,
  who,
}: {
  readonly t: Translate;
  readonly detail: IssuedLetterDetailView;
  readonly read: TemplateRead | undefined;
  readonly who: string;
}): ReactNode => {
  const letter = detail.letter;
  const template = read?.template;
  const version = read?.versions.find(
    (one) => one.letterTemplateVersionId === letter.letterTemplateVersionId,
  );
  const locale = letter.locale === 'ar' ? 'ar' : 'en';
  const body =
    version === undefined ? '' : filledBody(version.body[locale], detail.substitutedValues);
  return (
    <article
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
      className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 rounded-lg border border-border bg-white p-12 text-[15px] leading-7 shadow-sm print:border-0 print:shadow-none"
    >
      <header className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
        <span dir="ltr">{letter.referenceNumber}</span>
        <span>
          {letter.issuedAt.gregorian} · {letter.issuedAt.hijri}
        </span>
      </header>
      <h1 className="text-xl font-semibold">
        {template === undefined ? '' : textIn(template.name, locale)}
      </h1>
      <p className="text-sm text-muted-foreground print:hidden">{who}</p>
      <div className="whitespace-pre-wrap">{body === '' ? t('admin.letters.noText') : body}</div>
      {letter.signatory === undefined ? null : <p className="pt-8">{letter.signatory}</p>}
      {detail.valuesWithheld === true ? (
        <p className="text-xs text-muted-foreground print:hidden">
          {t('admin.letters.valuesWithheld')}
        </p>
      ) : null}
    </article>
  );
};
