import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import {
  AddCandidateForm,
  NewRequisitionForm,
  type HiringChoices,
} from '../../hiring/hiring-forms';
import { loadHiring, type HiringForDisplay } from '../../recruitment/api';
import { JobsTable, PipelineBoard, RecruitmentFigures, jobRows } from '../../recruitment/board';
import { inPipeline, loadBoard, type HiringBoard } from '../../recruitment/board-data';
import { employmentChoices, positionChoices, unitChoices } from '../../shell/choices';
import { FlashBanner } from '../../shell/form-kit';
import { readFlash } from '../../shell/form-result';
import { FLASH_PARAMETER } from '../../shell/form-result-names';
import { BUTTON_OUTLINE, BUTTON_PRIMARY, PageHeading, PageTabs } from '../../shell/page-tabs';
import { currentProfile, holds } from '../../shell/session-profile';
import { directionOf, hiringTranslator, isLanguage, type Language } from '../../recruitment/locale';
import {
  NothingReadable,
  RequisitionsSection,
  answeredNothing,
  type WorkspaceProps,
} from '../../recruitment/workspace';
import { CandidatesSection } from '../../recruitment/pipeline';

/**
 * Recruitment, redesigned (owner, 14 Dec 2026, mockup approved): the "On this page" bar became four
 * tabs with counts (Open jobs, Pipeline, Candidates, Headcount requests), one big card for the
 * applications waiting for a decision and white cards for the rest, the open jobs as one table, and
 * the pipeline as a board of stages. "New job opening" and "Add a candidate" are buttons at the top
 * that open their form on its own page.
 *
 * Every figure is the server's: totals counted in the database, the pipeline from its aggregate
 * read. Each part stands on its own permission, so a refused read shows a dash, not a zero.
 */

export const metadata: Metadata = { title: 'Hiring' };

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** Published job adverts a new candidate can apply to. */
const advertsOf = (hiring: HiringForDisplay, language: Language) =>
  (hiring.vacancies?.items ?? [])
    .filter((vacancy) => vacancy.status === 'published')
    .map((vacancy) => ({
      value: vacancy.vacancyId,
      label: (language === 'ar' ? vacancy.title.ar : vacancy.title.en) || vacancy.title.en,
    }));

const VIEWS = ['jobs', 'pipeline', 'candidates', 'requests', 'new-job', 'add-candidate'] as const;
type View = (typeof VIEWS)[number];

const viewOf = (asked: string | undefined): View => VIEWS.find((one) => one === asked) ?? 'jobs';

const Tabs = ({
  t,
  language,
  view,
  hiring,
  board,
}: WorkspaceProps & {
  readonly view: View;
  readonly hiring: HiringForDisplay;
  readonly board: HiringBoard;
}): ReactNode => (
  <PageTabs
    label={t('admin.hiring.board.tabs')}
    current={view}
    tabs={[
      { key: 'jobs', count: jobRows(hiring, language).length },
      { key: 'pipeline', count: inPipeline(board) },
      { key: 'candidates', count: hiring.candidates?.total },
      { key: 'requests', count: hiring.requisitions?.total },
    ].map(({ key, count }) => ({
      key,
      label: t(`admin.hiring.board.tab.${key}`),
      href: `/recruitment?view=${key}&lang=${language}`,
      ...(count === undefined ? {} : { count }),
    }))}
  />
);

const Body = ({
  t,
  language,
  view,
  hiring,
  board,
  units,
}: WorkspaceProps & {
  readonly view: View;
  readonly hiring: HiringForDisplay;
  readonly board: HiringBoard;
  readonly units: ReadonlyMap<string, string>;
}): ReactNode => {
  if (view === 'pipeline') {
    return <PipelineBoard t={t} language={language} board={board} hiring={hiring} />;
  }
  if (view === 'candidates') {
    return <CandidatesSection t={t} language={language} candidates={hiring.candidates} />;
  }
  if (view === 'requests') {
    return <RequisitionsSection t={t} language={language} requisitions={hiring.requisitions} />;
  }
  return <JobsTable t={t} language={language} rows={jobRows(hiring, language)} units={units} />;
};

const Heading = ({
  t,
  language,
  canOpen,
  canAdd,
}: Omit<WorkspaceProps, 'language'> & {
  readonly language: Language;
  readonly canOpen: boolean;
  readonly canAdd: boolean;
}): ReactNode => (
  <PageHeading title={t('admin.hiring.board.title')} lead={t('admin.hiring.board.lead')}>
    {canAdd ? (
      <a className={BUTTON_OUTLINE} href={`/recruitment?view=add-candidate&lang=${language}`}>
        {t('admin.hiring.board.addCandidate')}
      </a>
    ) : null}
    {canOpen ? (
      <a className={BUTTON_PRIMARY} href={`/recruitment?view=new-job&lang=${language}`}>
        {t('admin.hiring.board.newJob')}
      </a>
    ) : null}
  </PageHeading>
);

/** "New job opening" or "Add a candidate", each on its own page from the buttons at the top. */
const Forms = ({
  view,
  canOpen,
  canAdd,
  ...shared
}: Parameters<typeof NewRequisitionForm>[0] & {
  readonly view: View;
  readonly canOpen: boolean;
  readonly canAdd: boolean;
}): ReactNode => {
  if (view === 'new-job' && canOpen) return <NewRequisitionForm {...shared} />;
  if (view === 'add-candidate' && canAdd) return <AddCandidateForm {...shared} />;
  return null;
};

const today = (): string => new Date().toISOString().slice(0, 10);

const RecruitmentPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = hiringTranslator(language);
  const view = viewOf(single(parameters['view']));
  const [hiring, board, profile, flash, positions, units, people] = await Promise.all([
    loadHiring(),
    loadBoard(),
    currentProfile(),
    readFlash(single(parameters[FLASH_PARAMETER])),
    positionChoices(language),
    unitChoices(language),
    employmentChoices(language, { inForceOnly: true }),
  ]);
  const back = `/recruitment?lang=${language}`;
  const choices: HiringChoices = { positions, units, people, adverts: advertsOf(hiring, language) };
  const canOpen = holds(profile, 'recruitment.requisition.manage');
  const canAdd = holds(profile, 'recruitment.candidate.manage');
  const shared = { t, language, back, choices, bare: true };

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <Heading t={t} language={language} canOpen={canOpen} canAdd={canAdd} />
      <FlashBanner flash={flash} language={language} />
      {view === 'new-job' || view === 'add-candidate' ? (
        <Forms {...shared} view={view} canOpen={canOpen} canAdd={canAdd} />
      ) : answeredNothing(hiring) ? (
        <NothingReadable t={t} />
      ) : (
        <>
          <RecruitmentFigures
            t={t}
            language={language}
            hiring={hiring}
            board={board}
            today={today()}
          />
          <Tabs t={t} language={language} view={view} hiring={hiring} board={board} />
          <Body
            t={t}
            language={language}
            view={view}
            hiring={hiring}
            board={board}
            units={new Map(units.map((unit) => [unit.value, unit.label]))}
          />
        </>
      )}
    </div>
  );
};

export default RecruitmentPage;
