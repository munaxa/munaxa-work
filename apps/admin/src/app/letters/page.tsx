import type { ReactNode } from 'react';

import { loadLetters } from '../../letters/api';
import { IssuedTable, LetterFigures, RequestsTable, type BoardProps } from '../../letters/board';
import { directionOf, translator as lettersTranslator } from '../../letters/locale';
import { LetterTypesCard } from '../../letters/manage';
import { FindingsSection } from '../../letters/sections';
import { companyToday } from '../../reports/dates';
import { namesAndFaces } from '../../shell/choices';
import { FlashBanner } from '../../shell/form-kit';
import type { Translate } from '../../shell/locale';
import { BUTTON_OUTLINE, BUTTON_PRIMARY, PageHeading, PageTabs } from '../../shell/page-tabs';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { holds, type SessionProfile } from '../../shell/session-profile';

/**
 * Company > Letters (redesigned, owner 13 Dec 2026): the requests employees made and every letter
 * issued, in two tabs, with one big card for what is waiting. The letter types are set up under
 * Settings > Letter types (`?view=types`), with a shortcut here.
 *
 * Presentation only: every rule (who may approve, what a letter may show) stays in the Letters API.
 */

const VIEWS = ['requests', 'issued', 'types'] as const;
type LettersView = (typeof VIEWS)[number];

const viewOf = (asked: string | undefined): LettersView =>
  VIEWS.find((one) => one === asked) ?? 'requests';

const Buttons = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <>
    {holds(profile, 'letter.template.read') || holds(profile, 'letter.template.manage') ? (
      <a href={`/letters?view=types&lang=${language}`} className={BUTTON_OUTLINE}>
        ⚙ {t('admin.letters.typesButton')}
      </a>
    ) : null}
    {holds(profile, 'letter.request') && holds(profile, 'letter.issue') ? (
      <a href={`/letters/issue?lang=${language}`} className={BUTTON_PRIMARY}>
        {t('admin.letters.issueNew')}
      </a>
    ) : null}
  </>
);

const Body = ({ view, ...board }: BoardProps & { readonly view: LettersView }): ReactNode => {
  const { t, lt, language, letters } = board;
  const tabs = [
    { key: 'requests', label: t('admin.letters.tab.requests'), href: `/letters?lang=${language}` },
    {
      key: 'issued',
      label: t('admin.letters.tab.issued'),
      href: `/letters?view=issued&lang=${language}`,
    },
  ];
  return (
    <>
      <PageTabs label={t('admin.letters.tab.label')} tabs={tabs} current={view} />
      <LetterFigures {...board} />
      {view === 'issued' ? <IssuedTable {...board} /> : <RequestsTable {...board} />}
      {view === 'issued' && letters.findings.length > 0 ? (
        <FindingsSection t={lt} language={language} findings={letters.findings} />
      ) : null}
    </>
  );
};

export default async function LettersPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> {
  const context = await pageContext('/letters', searchParams);
  const { language, t, profile, back } = context;
  const lt = lettersTranslator(language);
  const view = viewOf(context.parameter('view'));
  const [letters, { names, faces }] = await Promise.all([loadLetters(), namesAndFaces(language)]);
  const types = view === 'types';

  return (
    <div dir={directionOf(language)} className="flex flex-col gap-6 p-8">
      <PageHeading
        title={types ? t('admin.letters.typesHeading') : lt('letters.label.letters')}
        lead={types ? t('admin.letters.typesLead') : t('admin.letters.lead')}
      >
        {types ? undefined : <Buttons t={t} language={language} profile={profile} />}
      </PageHeading>
      <FlashBanner flash={context.flash} language={language} />
      {types ? (
        <LetterTypesCard
          t={t}
          lt={lt}
          language={language}
          back={back}
          templates={letters.templates}
          versionsByTemplate={letters.versionsByTemplate}
          canManage={holds(profile, 'letter.template.manage')}
        />
      ) : (
        <Body
          view={view}
          t={t}
          lt={lt}
          language={language}
          back={back}
          letters={letters}
          names={names}
          faces={faces}
          canApprove={holds(profile, 'letter.approve')}
          canIssue={holds(profile, 'letter.issue')}
          today={companyToday()}
        />
      )}
    </div>
  );
}
