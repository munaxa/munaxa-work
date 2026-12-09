import type { ReactNode } from 'react';

import { loadLetters } from '../../letters/api';
import { directionOf, translator as lettersTranslator } from '../../letters/locale';
import { LetterRequestsCard, LetterTypesCard } from '../../letters/manage';
import { FindingsSection, IssuedSection, LetterContentSection } from '../../letters/sections';
import { employmentNames } from '../../shell/choices';
import { FlashBanner } from '../../shell/form-kit';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { holds } from '../../shell/session-profile';

/**
 * The letters screen: the letters HR has set up (with a "New letter" form, owner 9 Dec 2026), the
 * requests waiting on HR with Approve, Reject and Issue, and the register of issued letters.
 *
 * Presentation only: every rule (who may approve, what a letter may show) stays in the Letters API.
 * **`?lang=ar`** switches language *and* direction together.
 */
export default async function LettersPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> {
  const context = await pageContext('/letters', searchParams);
  const { language, t, profile, back } = context;
  const lt = lettersTranslator(language);
  const [letters, names] = await Promise.all([loadLetters(), employmentNames(language)]);
  const props = { t: lt, language };
  const manage = { t, lt, language, back };

  return (
    <div dir={directionOf(language)} className="flex flex-col gap-6 p-8">
      <h1 className="text-2xl font-medium">{lt('letters.label.letters')}</h1>
      <FlashBanner flash={context.flash} language={language} />

      <LetterTypesCard
        {...manage}
        templates={letters.templates}
        versionsByTemplate={letters.versionsByTemplate}
        canManage={holds(profile, 'letter.template.manage')}
      />
      <LetterRequestsCard
        {...manage}
        requests={letters.requests}
        templates={letters.templates}
        names={names}
        canApprove={holds(profile, 'letter.approve')}
        canIssue={holds(profile, 'letter.issue')}
      />
      <IssuedSection {...props} issued={letters.issued} />
      <LetterContentSection {...props} detail={letters.detail} withheld={letters.valuesWithheld} />
      <FindingsSection {...props} findings={letters.findings} />
    </div>
  );
}
