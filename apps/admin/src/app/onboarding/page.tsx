import type { ReactNode } from 'react';

import { FlashBanner } from '../../shell/form-kit';
import { pageContext } from '../../shell/page-context';
import { holds } from '../../shell/session-profile';
import { loadOnboarding } from '../../onboarding/api';
import { directionOf, textIn, translator } from '../../onboarding/locale';
import { jobNames } from '../../onboarding/names';
import {
  AwaitingSection,
  OnboardingsSection,
  OverdueSection,
  PlansSection,
} from '../../onboarding/sections';

/**
 * The onboarding screen: joiners, jobs still waiting for onboarding, late tasks and checklists.
 *
 * People are shown by name and employee number, and checklists by name (owner test 10 Dec 2026:
 * "onboarding lists UUIDs"). HR starts, moves on and finishes onboarding here, and adds checklists
 * (owner, 10 Dec 2026: "Build hiring"); every rule stays in the API.
 *
 * **`?lang=ar`** switches language *and* direction together.
 */

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const OnboardingPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/onboarding', searchParams);
  const { language, back, profile } = context;
  const t = translator(language);
  const [onboarding, names] = await Promise.all([loadOnboarding(), jobNames(language)]);
  const planNames = new Map(
    onboarding.plans.map((plan) => [plan.planId, textIn(plan.name, language)]),
  );
  const joinerOf = new Map(
    onboarding.onboardings.map((each) => [
      each.onboardingId,
      names.get(each.employmentId) ?? t('admin.onboarding.unknownJoiner'),
    ]),
  );

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-4xl flex-col gap-6 p-8"
    >
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t('onboarding.label.onboarding')}</h1>
      </header>
      <FlashBanner flash={context.flash} language={language} />

      <OnboardingsSection
        t={t}
        language={language}
        onboardings={onboarding.onboardings}
        unavailable={onboarding.unavailable}
        names={names}
        planNames={planNames}
        back={back}
      />
      <AwaitingSection
        t={t}
        language={language}
        awaiting={onboarding.awaiting}
        names={names}
        plans={onboarding.plans}
        back={back}
      />
      <OverdueSection
        t={t}
        language={language}
        overdue={onboarding.overdue}
        joinerOf={joinerOf}
        back={back}
      />
      <PlansSection
        t={t}
        language={language}
        plans={onboarding.plans}
        back={back}
        canManage={holds(profile, 'onboarding.plan.manage')}
      />
    </div>
  );
};

export default OnboardingPage;
