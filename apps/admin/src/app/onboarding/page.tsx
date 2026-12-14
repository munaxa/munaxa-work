import type { ReactNode } from 'react';

import { FlashBanner } from '../../shell/form-kit';
import { jobPeople } from '../../shell/choices';
import { pageContext } from '../../shell/page-context';
import { BUTTON_OUTLINE, BUTTON_PRIMARY, PageHeading, PageTabs } from '../../shell/page-tabs';
import { holds } from '../../shell/session-profile';
import { loadOnboarding, type OnboardingForDisplay } from '../../onboarding/api';
import {
  JoinersTable,
  OnboardingFigures,
  activeJoiners,
  type JoinerName,
  type OnboardingTab,
} from '../../onboarding/board';
import { directionOf, textIn, translator, type Language } from '../../onboarding/locale';
import { jobLabel } from '../../onboarding/names';
import {
  AwaitingSection,
  OverdueSection,
  PlansSection,
  type Translate,
} from '../../onboarding/sections';

/**
 * Onboarding, redesigned (owner, 14 Dec 2026, mockup approved): tabs with counts instead of four
 * stacked sections (Joiners, Not started yet, Overdue tasks, Checklists), one big card for the tasks
 * past their date and white cards for the rest, and the joiners as one table.
 *
 * People are shown by name and employee number, and checklists by name (owner test 10 Dec 2026:
 * "onboarding lists UUIDs"). HR starts, moves on and finishes onboarding here, and adds checklists;
 * every rule stays in the API.
 *
 * **`?lang=ar`** switches language *and* direction together.
 */

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const TABS: readonly OnboardingTab[] = ['joiners', 'waiting', 'overdue', 'checklists'];

const tabOf = (asked: string | undefined): OnboardingTab =>
  TABS.find((one) => one === asked) ?? 'joiners';

const Tabs = ({
  t,
  language,
  view,
  onboarding,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly view: OnboardingTab;
  readonly onboarding: OnboardingForDisplay;
}): ReactNode => {
  const counts: Readonly<Record<OnboardingTab, number>> = {
    joiners: activeJoiners(onboarding).length,
    waiting: onboarding.awaiting.length,
    overdue: onboarding.overdue.length,
    checklists: onboarding.plans.length,
  };
  return (
    <PageTabs
      label={t('admin.onboarding.board.tabs')}
      current={view}
      tabs={TABS.map((key) => ({
        key,
        label: t(`admin.onboarding.board.tab.${key}`),
        href: `/onboarding?view=${key}&lang=${language}`,
        count: counts[key],
      }))}
    />
  );
};

interface Shared {
  readonly t: Translate;
  readonly language: Language;
  readonly onboarding: OnboardingForDisplay;
  readonly people: ReadonlyMap<string, JoinerName>;
  readonly names: ReadonlyMap<string, string>;
  readonly planNames: ReadonlyMap<string, string>;
  readonly back: string;
  readonly canManage: boolean;
}

const Body = ({ view, ...shared }: Shared & { readonly view: OnboardingTab }): ReactNode => {
  const { t, language, onboarding, names, back } = shared;
  if (view === 'waiting') {
    return (
      <AwaitingSection
        t={t}
        language={language}
        awaiting={onboarding.awaiting}
        names={names}
        plans={onboarding.plans}
        back={back}
      />
    );
  }
  if (view === 'overdue') {
    const joinerOf = new Map(
      onboarding.onboardings.map((each) => [
        each.onboardingId,
        names.get(each.employmentId) ?? t('admin.onboarding.unknownJoiner'),
      ]),
    );
    return (
      <OverdueSection
        t={t}
        language={language}
        overdue={onboarding.overdue}
        joinerOf={joinerOf}
        back={back}
      />
    );
  }
  if (view === 'checklists') {
    return (
      <PlansSection
        t={t}
        language={language}
        plans={onboarding.plans}
        back={back}
        canManage={shared.canManage}
      />
    );
  }
  return <JoinersTable {...shared} />;
};

const OnboardingPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/onboarding', searchParams);
  const { language, profile } = context;
  const t = translator(language);
  const view = tabOf(context.parameter('view'));
  const [onboarding, jobs] = await Promise.all([loadOnboarding(), jobPeople(language)]);
  const shared: Shared = {
    t,
    language,
    onboarding,
    people: new Map(jobs.map((job) => [job.employmentId, job])),
    names: new Map(jobs.map((job) => [job.employmentId, jobLabel(job)])),
    planNames: new Map(onboarding.plans.map((plan) => [plan.planId, textIn(plan.name, language)])),
    back: `/onboarding?view=${view}&lang=${language}`,
    canManage: holds(profile, 'onboarding.plan.manage'),
  };

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <PageHeading title={t('onboarding.label.onboarding')} lead={t('admin.onboarding.board.lead')}>
        <a className={BUTTON_OUTLINE} href={`/onboarding?view=checklists&lang=${language}`}>
          {t('admin.onboarding.board.checklistsButton')}
        </a>
        <a className={BUTTON_PRIMARY} href={`/onboarding?view=waiting&lang=${language}`}>
          {t('admin.onboarding.board.start')}
        </a>
      </PageHeading>
      <FlashBanner flash={context.flash} language={language} />
      <OnboardingFigures t={t} language={language} onboarding={onboarding} />
      <Tabs t={t} language={language} view={view} onboarding={onboarding} />
      <Body {...shared} view={view} />
    </div>
  );
};

export default OnboardingPage;
