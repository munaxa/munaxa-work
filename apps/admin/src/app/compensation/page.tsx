import type { ReactNode } from 'react';

import { loadCompensation } from '../../compensation/api';
import { employmentChoices, employmentNames } from '../../shell/choices';
import { translator as adminTranslator } from '../../shell/locale';
import { PaySetup } from '../../compensation/setup-forms';
import { FlashBanner } from '../../shell/form-kit';
import { readFlash } from '../../shell/form-result';
import { currentProfile, holds } from '../../shell/session-profile';
import { directionOf, isLanguage, translator, type Language } from '../../compensation/locale';
import {
  AdjustmentsSection,
  DashboardSection,
  OneTimeSection,
  RecurringSection,
} from '../../compensation/sections';
import {
  BoundariesSection,
  ComponentsSection,
  HistorySection,
  ImportsSection,
  PlansSection,
  StructuresSection,
} from '../../compensation/configuration';

/**
 * The compensation administration screen.
 *
 * Presentation only: it consumes the module's published contracts and the API, and holds no business
 * logic of its own — no rule about who may approve, no arithmetic on an amount, no percentage
 * resolved a second time. Those live in the domain and the application service, and a screen that
 * reimplemented them would be a second, weaker answer to a question the API already decided.
 *
 * **`?lang=ar`** switches language *and* direction together. Direction follows language and is never
 * a separate control — separating them is how a page ends up left-aligned in Arabic.
 *
 * **Pay setup and salaries are entered here** (new-customer walkthrough E16): "Set up pay" until
 * the company has a published plan and basic salary, then "Salary" for each job. Approving a pay
 * change stays with the payroll approver, on this screen too.
 *
 * **There is no payroll here, no employee self-service and no manager self-service.** Payroll has
 * its own screen and the portals are their own apps.
 */

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** The register, the names behind it, and whether this reader may decide pay changes. */
const loadPage = async (
  language: Language,
  parameters: Record<string, string | string[] | undefined>,
) => {
  const [compensation, names, profile, flash, jobs] = await Promise.all([
    loadCompensation(),
    employmentNames(language),
    currentProfile(),
    readFlash(single(parameters['r'])),
    employmentChoices(language),
  ]);
  const approval = holds(profile, 'compensation.approve')
    ? { back: `/compensation?lang=${language}`, language }
    : undefined;
  const pay = {
    plans: compensation.plans,
    components: compensation.components,
    jobs,
    profile,
  };
  return { compensation, names, flash, approval, pay };
};

/** "Add a bonus" (owner, 13 Dec 2026), for somebody who may record pay. */
const BonusButton = ({
  language,
  profile,
}: {
  readonly language: Language;
  readonly profile: Parameters<typeof holds>[0];
}): ReactNode =>
  holds(profile, 'compensation.manage') ? (
    <a
      href={`/compensation/bonus?lang=${language}`}
      className="inline-flex items-center rounded-md bg-[#5b1a2b] px-4 py-2 text-sm font-medium text-white hover:bg-[#3b0d22]"
    >
      {adminTranslator(language)('admin.bonus.button')}
    </a>
  ) : null;

const CompensationPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = translator(language);
  const { compensation, flash, approval, names, pay } = await loadPage(language, parameters);
  const decisions = { names, ...(approval === undefined ? {} : { approval }) };

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-4xl flex-col gap-6 p-8"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('compensation.label.compensation')}</h1>
        <BonusButton language={language} profile={pay.profile} />
      </header>

      <FlashBanner flash={flash} language={language} />

      <PaySetup t={adminTranslator(language)} language={language} {...pay} />

      <DashboardSection
        t={t}
        language={language}
        dashboard={compensation.dashboard}
        unavailable={compensation.unavailable}
      />
      <RecurringSection
        t={t}
        language={language}
        {...decisions}
        recurring={compensation.recurring}
      />
      <OneTimeSection t={t} language={language} {...decisions} oneTime={compensation.oneTime} />
      <AdjustmentsSection
        t={t}
        language={language}
        {...decisions}
        adjustments={compensation.adjustments}
      />
      <PlansSection t={t} language={language} plans={compensation.plans} />
      <StructuresSection
        t={t}
        language={language}
        structures={compensation.structures}
        grades={compensation.grades}
        scales={compensation.scales}
        steps={compensation.steps}
      />
      <ComponentsSection t={t} language={language} components={compensation.components} />
      <HistorySection
        t={t}
        language={language}
        history={compensation.history}
        future={compensation.future}
      />
      <ImportsSection t={t} language={language} imports={compensation.imports} />
      <BoundariesSection t={t} language={language} />
    </div>
  );
};

export default CompensationPage;
