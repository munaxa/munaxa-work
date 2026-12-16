import type { ReactNode } from 'react';
import { Page, PageHeader } from '@munaxa/ui';

import { loadCompensation } from '../../compensation/api';
import { employmentChoices, namesAndFaces } from '../../shell/choices';
import { translator as adminTranslator } from '../../shell/locale';
import { PaySetupCard, SalaryForm } from '../../compensation/setup-forms';
import { AllowanceForm } from '../../compensation/allowance-form';
import {
  CompensationFigures,
  CompensationShortcuts,
  CompensationViewButtons,
  compensationViewOf,
  type CompensationView,
} from '../../compensation/views';
import { FlashBanner } from '../../shell/form-kit';
import { readFlash } from '../../shell/form-result';
import { currentProfile, holds } from '../../shell/session-profile';
import { directionOf, isLanguage, translator, type Language } from '../../compensation/locale';
import { AdjustmentsSection, OneTimeSection, RecurringSection } from '../../compensation/sections';
import {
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
  const [compensation, { names, faces }, profile, flash, jobs] = await Promise.all([
    loadCompensation(),
    namesAndFaces(language),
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
  return { compensation, names, faces, flash, approval, pay };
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

type Loaded = Awaited<ReturnType<typeof loadPage>>;

/** Pay setup: plans, structures, components, history and imports. */
const SetupView = ({
  language,
  loaded,
}: {
  readonly language: Language;
  readonly loaded: Loaded;
}): ReactNode => {
  const t = translator(language);
  const { compensation, pay } = loaded;
  const setup = { t: adminTranslator(language), language, ...pay };
  return (
    <div className="flex flex-col gap-6">
      <PaySetupCard {...setup} />
      <AllowanceForm {...setup} />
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
    </div>
  );
};

/** The chosen view's content: one view at a time, like Payroll. */
const ViewContent = ({
  view,
  language,
  loaded,
}: {
  readonly view: CompensationView;
  readonly language: Language;
  readonly loaded: Loaded;
}): ReactNode => {
  const t = translator(language);
  const admin = adminTranslator(language);
  const { compensation, approval, names, faces, pay } = loaded;
  const decisions = { names, faces, ...(approval === undefined ? {} : { approval }) };
  const setup = { t: admin, language, ...pay };
  return (
    <>
      {view === 'overview' ? (
        <div className="flex flex-col gap-6">
          <PaySetupCard {...setup} />
          <CompensationFigures t={admin} language={language} dashboard={compensation.dashboard} />
          <CompensationShortcuts t={admin} language={language} profile={pay.profile} />
        </div>
      ) : null}
      {view === 'salaries' ? (
        <div className="flex flex-col gap-6">
          <SalaryForm {...setup} />
          <RecurringSection
            t={t}
            language={language}
            {...decisions}
            recurring={compensation.recurring}
          />
        </div>
      ) : null}
      {view === 'one-time' ? (
        <OneTimeSection t={t} language={language} {...decisions} oneTime={compensation.oneTime} />
      ) : null}
      {view === 'adjustments' ? (
        <AdjustmentsSection
          t={t}
          language={language}
          {...decisions}
          adjustments={compensation.adjustments}
        />
      ) : null}
      {view === 'setup' ? <SetupView language={language} loaded={loaded} /> : null}
    </>
  );
};

const CompensationPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = translator(language);
  const admin = adminTranslator(language);
  const view = compensationViewOf(single(parameters['view']));
  const loaded = await loadPage(language, parameters);
  const { flash, pay } = loaded;

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          title={t('compensation.label.compensation')}
          description={admin('admin.compensationView.lead')}
          actions={<BonusButton language={language} profile={pay.profile} />}
        />
        <FlashBanner flash={flash} language={language} />
        <CompensationViewButtons t={admin} language={language} current={view} />
        <ViewContent view={view} language={language} loaded={loaded} />
      </Page>
    </div>
  );
};

export default CompensationPage;
