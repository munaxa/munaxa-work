import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader, Stack } from '@munaxa/ui';
import { AccessState } from '../../shell/access-state';
import { translator as adminTranslator } from '../../shell/locale';
import { accessOf } from '../../shell/screen-access';

import { loadPayrollWorkspace, type PayrollWorkspace } from '../../payroll/api';
import {
  directionOf,
  isLanguage,
  payrollTranslator,
  type Language,
  type Translate,
} from '../../payroll/locale';
import type { PayrollPeriodView } from '@work/payroll/contracts';
import {
  PayrollOverview,
  RunsSection,
  WorkspaceBoundaries,
  answeredNothing,
} from '../../payroll/workspace';
import { PeriodsSection } from '../../payroll/configuration';
import { RunPayrollSection } from '../../payroll/controls';
import { legalEntityChoices, type PayrollSetup } from '../../payroll/setup-forms';
import { PaySettings, payPartOf, type PayPart } from '../../payroll/pay-settings';
import { loadProvidentSetup, type ProvidentSetupData } from '../../payroll/provident-form';
import { FlashBanner } from '../../shell/form-kit';
import { readFlash } from '../../shell/form-result';
import { currentProfile, holds, type SessionProfile } from '../../shell/session-profile';
import { chosenPeriod, loadRecentRuns, runOf, type RunWithMoney } from '../../payroll/overview';
import { MonthStepper, PayTiles, RecentRuns, StepsCard } from '../../payroll/overview-cards';
import { QuickActions, StatutoryCard, type QuickAction } from '../../payroll/overview-actions';
import { PayViewButtons, payViewOf, type PayView } from '../../payroll/views';

/**
 * Payroll, as work rather than as eighteen cards.
 *
 * The screen this replaced stacked eighteen `Card`s down one column, and most of them described a
 * single run the composition had chosen by taking the first row of a page — so an operator could
 * not look at last month's payroll, and nothing told them they were not already. The order here is
 * the operator's own: what the tenant's payroll is doing, then every run they can open, then the
 * configuration those runs are calculated from.
 *
 * **Every figure is the server's** on the run and set-up views: the five figures are the
 * dashboard's own counts and the totals beside each section are `PagedResult.total`.
 *
 * **Refused, empty and populated are three answers.** Each section stands on its own read, and when
 * not one of them answered the whole workspace says so once rather than five times.
 *
 * **`?lang=ar`** switches language *and* direction together.
 *
 * **Calculating starts here** (F26): one button per open period, for a person holding
 * `payroll.calculate`, and a form to add a deduction for `payroll.manage`. Approving, finalizing
 * and reversing are on the run's own page. No `loading.tsx` wraps this page, because a skeleton
 * above a page that saves stops the browser following the redirect back.
 *
 * **Overview first** (owner pick 9 Dec 2026): the page opens on the chosen month at a glance, and
 * its other parts are views behind coloured buttons. The Overview adds up the run's own results
 * per currency for its money; every other figure is still the server's.
 */

export const metadata: Metadata = { title: 'Payroll' };

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

type SetupProps = Omit<Parameters<typeof PayrollSetup>[0], 'workspace'> & {
  readonly workspace: PayrollWorkspace;
  readonly provident?: ProvidentSetupData | undefined;
};

/** The run-and-set-up views: what the menu's Pay runs, Pay periods and Pay setup used to scroll to. */
const PayrollBody = ({
  t,
  language,
  legalEntities,
  profile,
  workspace,
  provident,
  view,
  part,
}: SetupProps & {
  readonly view: Exclude<PayView, 'overview'>;
  readonly part: PayPart | undefined;
}): ReactNode => {
  switch (view) {
    case 'periods':
      return (
        <div id="pay-periods" className="scroll-mt-24">
          <PeriodsSection
            t={t}
            language={language}
            periods={workspace.periods}
            groups={workspace.groups}
          />
        </div>
      );
    case 'setup':
      return (
        <PaySettings
          {...{ t, language, legalEntities, profile, workspace, provident }}
          part={part}
        />
      );
    default:
      return (
        <Stack gap={8}>
          <div id="run-payroll" className="scroll-mt-24">
            <RunPayrollSection
              t={t}
              language={language}
              periods={workspace.periods}
              runs={workspace.runs}
              profile={profile}
            />
          </div>
          <div id="pay-runs" className="scroll-mt-24">
            <RunsSection t={t} language={language} runs={workspace.runs} />
          </div>
        </Stack>
      );
  }
};

/** The Overview's shortcuts, each only for a person who may use it. */
const quickActionsFor = (
  language: Language,
  profile: SessionProfile | undefined,
  current: RunWithMoney | undefined,
): QuickAction[] => [
  ...(holds(profile, 'payroll.calculate')
    ? [
        {
          key: 'calculate',
          href: `/payroll?view=runs&lang=${language}#run-payroll`,
          icon: 'payroll',
        },
      ]
    : []),
  ...(holds(profile, 'payroll.payment')
    ? [{ key: 'bank', href: `/reports?lang=${language}#bank-transfer`, icon: 'loans' }]
    : []),
  ...(current === undefined
    ? []
    : [
        {
          key: 'payslips',
          href: `/payroll/runs/${current.run.payrollRunId}?lang=${language}`,
          icon: 'documents',
        },
      ]),
  ...(holds(profile, 'payroll.export')
    ? [{ key: 'reports', href: `/reports?lang=${language}#reports-pay`, icon: 'reports' }]
    : []),
];

/** The Overview: the chosen month at a glance. */
const OverviewBody = ({
  t,
  language,
  workspace,
  profile,
  chosen,
  recent,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly workspace: PayrollWorkspace;
  readonly profile: SessionProfile | undefined;
  readonly chosen: PayrollPeriodView | undefined;
  readonly recent: readonly RunWithMoney[];
}): ReactNode => {
  const runs = workspace.runs?.items ?? [];
  const chosenRun = chosen === undefined ? undefined : runOf(runs, chosen.payrollPeriodId);
  const at = recent.findIndex((one) => one.run.payrollRunId === chosenRun?.payrollRunId);
  const current = at === -1 ? undefined : recent[at];
  const previous = at === -1 ? undefined : recent[at + 1];
  return (
    <Stack gap={6}>
      <PayTiles
        t={t}
        language={language}
        dashboard={workspace.dashboard}
        current={current}
        previous={previous}
        chosen={chosen}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <StepsCard t={t} language={language} run={chosenRun} />
        <RecentRuns t={t} language={language} runs={recent} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <QuickActions t={t} actions={quickActionsFor(language, profile, current)} />
        <StatutoryCard t={t} language={language} current={current} chosen={chosen} />
      </div>
    </Stack>
  );
};

/** The month stepper and the main button, beside the title. */
const HeaderActions = ({
  t,
  language,
  periods,
  chosen,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly periods: readonly PayrollPeriodView[];
  readonly chosen: PayrollPeriodView | undefined;
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <div className="flex flex-wrap items-center gap-2">
    {chosen === undefined ? null : (
      <MonthStepper t={t} language={language} periods={periods} chosen={chosen} />
    )}
    {holds(profile, 'payroll.calculate') ? (
      <a
        href={`/payroll?view=runs&lang=${language}#run-payroll`}
        className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
      >
        {t('admin.payrollOverview.action.calculate')}
      </a>
    ) : null}
  </div>
);

/** The Overview's month and its recent runs with their money; nothing for the other views. */
const overviewFacts = async (
  view: PayView,
  workspace: PayrollWorkspace,
  requested: string | undefined,
): Promise<{
  readonly chosen: PayrollPeriodView | undefined;
  readonly recent: readonly RunWithMoney[];
}> => {
  if (view !== 'overview') return { chosen: undefined, recent: [] };
  const periods = workspace.periods?.items ?? [];
  const runs = workspace.runs?.items ?? [];
  const chosen = chosenPeriod(periods, runs, requested);
  return { chosen, recent: await loadRecentRuns(runs, periods, chosen) };
};

/** Below the heading: the tabs and figures for the daily views, or Settings › Pay. */
const PayrollContent = ({
  chosen,
  recent,
  ...props
}: SetupProps & {
  readonly view: PayView;
  readonly part: PayPart | undefined;
  readonly chosen: PayrollPeriodView | undefined;
  readonly recent: readonly RunWithMoney[];
}): ReactNode => {
  const { t, language, profile, workspace, view } = props;
  if (view === 'overview') {
    return (
      <>
        <PayViewButtons t={t} language={language} current={view} profile={profile} />
        <OverviewBody {...{ t, language, workspace, profile, chosen, recent }} />
      </>
    );
  }
  if (view === 'setup') return <PayrollBody {...props} view={view} />;
  return (
    <>
      <PayViewButtons t={t} language={language} current={view} profile={profile} />
      <PayrollOverview
        t={t}
        language={language}
        dashboard={workspace.dashboard}
        view={view}
        canCalculate={holds(profile, 'payroll.calculate')}
      />
      <PayrollBody {...props} view={view} />
    </>
  );
};

/** Payroll's own heading, or Settings › Pay's. */
const headingOf = (
  t: Translate,
  settings: boolean,
): { readonly title: string; readonly description: string } =>
  settings
    ? { title: t('admin.paySettings.title'), description: t('admin.paySettings.lead') }
    : { title: t('payroll.label.payroll'), description: t('payroll.label.payrollLead') };

const PayrollPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = payrollTranslator(language);
  const view = payViewOf(single(parameters['view']));
  const [workspace, profile, flash, legalEntities] = await Promise.all([
    loadPayrollWorkspace(),
    currentProfile(),
    readFlash(single(parameters['r'])),
    legalEntityChoices(language),
  ]);
  const { chosen, recent } = await overviewFacts(view, workspace, single(parameters['period']));
  const nothing = answeredNothing(workspace);
  const provident = view === 'setup' ? await loadProvidentSetup(language, profile) : undefined;
  // H-3: when nothing answered, say why — signed out, not permitted, or unavailable — rather than
  // always "not signed in".
  const access = nothing ? await accessOf('/payroll/dashboard') : 'ok';
  const screen = adminTranslator(language)('admin.nav.payroll');
  const periods = workspace.periods?.items ?? [];
  const settings = view === 'setup';
  const part = payPartOf(single(parameters['part']));

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          {...headingOf(t, settings)}
          actions={
            nothing || settings ? undefined : (
              <HeaderActions {...{ t, language, periods, chosen, profile }} />
            )
          }
        />
        <FlashBanner flash={flash} language={language} />
        {nothing ? (
          <AccessState state={access} language={language} screen={screen} />
        ) : (
          <PayrollContent
            {...{ t, language, legalEntities, profile, workspace, provident, view, part }}
            {...{ chosen, recent }}
          />
        )}
        <WorkspaceBoundaries t={t} />
      </Page>
    </div>
  );
};

export default PayrollPage;
