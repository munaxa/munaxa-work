import type { ReactNode } from 'react';
import { Page, PageHeader } from '@munaxa/ui';
import type { CompensationSetupChangeView } from '@work/compensation/contracts';

import { loadCompensation } from '../../compensation/api';
import { employmentChoices, namesAndFaces, type JobPerson } from '../../shell/choices';
import { actorJobs } from '../../shell/actors';
import { apiRead } from '../../shell/api-request';
import { SetupChangesSection } from '../../compensation/setup-changes';
import { translator as adminTranslator, type Translate } from '../../shell/locale';
import { AdjustmentForm, PaySetupCard, SalaryForm } from '../../compensation/setup-forms';
import { AllowanceForm } from '../../compensation/allowance-form';
import { AddPayItem } from '../../compensation/pay-item-form';
import {
  CompensationFigures,
  CompensationShortcuts,
  CompensationViewButtons,
  PaySettingsTabs,
  SettingsShortcut,
  compensationViewOf,
  setupHref,
  setupPartOf,
  type CompensationView,
  type SetupPart,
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
/** "Name (EMP-…)", or the number alone when the name may not be read. */
const labelOfJob = (job: JobPerson): string =>
  job.name === undefined
    ? job.number
    : job.number === ''
      ? job.name
      : `${job.name} (${job.number})`;

const loadPage = async (
  language: Language,
  parameters: Record<string, string | string[] | undefined>,
) => {
  const [compensation, { names, faces }, profile, flash, jobs, setupChanges] = await Promise.all([
    loadCompensation(),
    namesAndFaces(language),
    currentProfile(),
    readFlash(single(parameters['r'])),
    employmentChoices(language),
    apiRead<{ readonly items: readonly CompensationSetupChangeView[] }>(
      '/compensation/setup-changes',
    ),
  ]);
  const changes = setupChanges?.items ?? [];
  const approval = holds(profile, 'compensation.approve')
    ? { back: `/compensation?lang=${language}`, language }
    : undefined;
  const pay = {
    plans: compensation.plans,
    components: compensation.components,
    jobs,
    profile,
  };
  // Who decided each change, by name (owner, 17 Dec 2026: no "user:<id>" on History).
  const deciders = await actorJobs(
    [
      ...compensation.history.map((change) => change.actor),
      ...changes.map((change) => change.changedBy),
    ],
    faces,
    language,
  );
  const actors = new Map([...deciders].map(([actor, job]) => [actor, labelOfJob(job)] as const));
  const people = new Map(
    [...faces].map(([employmentId, job]) => [employmentId, labelOfJob(job)] as const),
  );
  return { compensation, names, faces, flash, approval, pay, actors, people, changes };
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

interface PartContext {
  readonly t: ReturnType<typeof translator>;
  readonly language: Language;
  readonly loaded: Loaded;
  readonly setup: Parameters<typeof PaySetupCard>[0];
  readonly changeItems: { readonly admin: Translate; readonly back: string } | undefined;
  readonly changePlans: { readonly admin: Translate; readonly back: string } | undefined;
}

/** One part of Settings › Pay. */
const setupPart = (part: SetupPart, context: PartContext): ReactNode => {
  const { t, language, loaded, setup, changeItems, changePlans } = context;
  const { compensation, people, actors } = loaded;
  const { components } = compensation;
  switch (part) {
    case 'allowances':
      return (
        <>
          <PaySetupCard {...setup} />
          <AllowanceForm {...setup} />
          <ComponentsSection
            {...{ t, language }}
            components={components.filter((one) => one.kind === 'allowance')}
            change={changeItems}
          />
        </>
      );
    case 'plans':
      return <PlansSection {...{ t, language }} plans={compensation.plans} change={changePlans} />;
    case 'structures':
      return (
        <StructuresSection
          {...{ t, language }}
          structures={compensation.structures}
          grades={compensation.grades}
          scales={compensation.scales}
          steps={compensation.steps}
        />
      );
    case 'items':
      return (
        <>
          {changeItems === undefined ? null : (
            <div className="flex justify-end">
              <AddPayItem t={changeItems.admin} back={changeItems.back} />
            </div>
          )}
          <ComponentsSection {...{ t, language, components }} change={changeItems} />
        </>
      );
    case 'history':
      return (
        <>
          <SetupChangesSection
            admin={setup.t}
            {...{ language, actors }}
            changes={loaded.changes}
            components={compensation.components}
            plans={compensation.plans}
          />
          <HistorySection
            {...{ t, language, actors }}
            history={compensation.history}
            future={compensation.future}
            names={people}
          />
        </>
      );
    default:
      return <ImportsSection {...{ t, language }} imports={compensation.imports} />;
  }
};

/**
 * Settings › Pay, Compensation's part (owner, 17 Dec 2026, pick B): one part at a time under tabs,
 * the payroll settings one tab away.
 */
const SetupView = ({
  language,
  loaded,
  part,
}: {
  readonly language: Language;
  readonly loaded: Loaded;
  readonly part: SetupPart;
}): ReactNode => {
  const t = translator(language);
  const { pay } = loaded;
  const admin = adminTranslator(language);
  const setup = { t: admin, language, ...pay };
  const back = setupHref(language, part);
  const changeItems = holds(pay.profile, 'compensation.component.manage')
    ? { admin, back }
    : undefined;
  const changePlans = holds(pay.profile, 'compensation.plan.manage') ? { admin, back } : undefined;
  return (
    <div className="flex flex-col gap-6">
      {setupPart(part, { t, language, loaded, setup, changeItems, changePlans })}
    </div>
  );
};

/** The chosen view's content: one view at a time, like Payroll. */
const ViewContent = ({
  view,
  part,
  language,
  loaded,
}: {
  readonly view: CompensationView;
  readonly part: SetupPart;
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
        <div className="flex flex-col gap-4">
          {/* "Add a bonus" lives with one-time pay (owner, 17 Dec 2026: not at the top). */}
          <div className="flex justify-end">
            <BonusButton language={language} profile={pay.profile} />
          </div>
          <OneTimeSection t={t} language={language} {...decisions} oneTime={compensation.oneTime} />
        </div>
      ) : null}
      {view === 'adjustments' ? (
        <div className="flex flex-col gap-6">
          <AdjustmentForm {...setup} />
          <AdjustmentsSection
            t={t}
            language={language}
            {...decisions}
            adjustments={compensation.adjustments}
          />
        </div>
      ) : null}
      {view === 'setup' ? <SetupView language={language} loaded={loaded} part={part} /> : null}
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
  const part = setupPartOf(single(parameters['part']));
  const settings = view === 'setup';
  const loaded = await loadPage(language, parameters);
  const { flash, pay } = loaded;

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        {settings ? (
          <PageHeader
            title={admin('admin.paySettings.title')}
            description={admin('admin.paySettings.lead')}
          />
        ) : (
          <PageHeader
            title={t('compensation.label.compensation')}
            description={admin('admin.compensationView.lead')}
            actions={
              holds(pay.profile, 'compensation.component.manage') ||
              holds(pay.profile, 'compensation.manage') ? (
                <SettingsShortcut
                  href={setupHref(language, 'allowances')}
                  label={admin('admin.paySettings.shortcut')}
                />
              ) : undefined
            }
          />
        )}
        {settings ? (
          <PaySettingsTabs t={admin} language={language} current={part} />
        ) : (
          <CompensationViewButtons t={admin} language={language} current={view} />
        )}
        <FlashBanner flash={flash} language={language} />
        <ViewContent view={view} part={part} language={language} loaded={loaded} />
      </Page>
    </div>
  );
};

export default CompensationPage;
