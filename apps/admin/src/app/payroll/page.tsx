import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader, Stack } from '@munaxa/ui';
import { AccessState } from '../../shell/access-state';
import { translator as adminTranslator } from '../../shell/locale';
import { accessOf } from '../../shell/screen-access';

import { loadPayrollWorkspace, type PayrollWorkspace } from '../../payroll/api';
import { directionOf, isLanguage, payrollTranslator, type Language } from '../../payroll/locale';
import {
  PayrollOverview,
  RunsSection,
  WorkspaceBoundaries,
  answeredNothing,
} from '../../payroll/workspace';
import { DefinitionsSection, GroupsSection, PeriodsSection } from '../../payroll/configuration';
import { DeductionForm, RunPayrollSection } from '../../payroll/controls';
import { PayrollSetup, legalEntityChoices } from '../../payroll/setup-forms';
import { FlashBanner } from '../../shell/form-kit';
import { readFlash } from '../../shell/form-result';
import { currentProfile } from '../../shell/session-profile';

/**
 * Payroll, as work rather than as eighteen cards.
 *
 * The screen this replaced stacked eighteen `Card`s down one column, and most of them described a
 * single run the composition had chosen by taking the first row of a page — so an operator could
 * not look at last month's payroll, and nothing told them they were not already. The order here is
 * the operator's own: what the tenant's payroll is doing, then every run they can open, then the
 * configuration those runs are calculated from.
 *
 * **Every figure is the server's.** The five overview figures are the dashboard's own counts and the
 * totals beside each section are `PagedResult.total`. Nothing here totals a column or works out
 * which run is current.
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
 */

export const metadata: Metadata = { title: 'Payroll' };

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** The workspace's sections: daily work first, then the set-up it runs on. */
const PayrollBody = ({
  t,
  language,
  legalEntities,
  profile,
  workspace,
}: Omit<Parameters<typeof PayrollSetup>[0], 'workspace'> & {
  readonly workspace: PayrollWorkspace;
}): ReactNode => (
  <Stack gap={8}>
    {/* Daily work first, then the set-up it runs on; each has an address of its own so
        the menu's Pay runs, Pay periods and Pay setup land on it (6 Dec 2026 menu). */}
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
    <div id="pay-periods" className="scroll-mt-24">
      <PeriodsSection
        t={t}
        language={language}
        periods={workspace.periods}
        groups={workspace.groups}
      />
    </div>
    <div id="pay-setup" className="flex scroll-mt-24 flex-col gap-8">
      <PayrollSetup {...{ t, language, legalEntities, profile, workspace }} />
      <GroupsSection t={t} language={language} groups={workspace.groups} />
      <DefinitionsSection
        t={t}
        language={language}
        definitions={workspace.definitions}
        group={workspace.definitionsGroup}
      />
      <DeductionForm
        t={t}
        language={language}
        group={workspace.definitionsGroup}
        profile={profile}
      />
    </div>
  </Stack>
);

const PayrollPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = payrollTranslator(language);
  const [workspace, profile, flash, legalEntities] = await Promise.all([
    loadPayrollWorkspace(),
    currentProfile(),
    readFlash(single(parameters['r'])),
    legalEntityChoices(language),
  ]);
  // H-3: when nothing answered, say why — signed out, not permitted, or unavailable — rather than
  // always "not signed in".
  const access = answeredNothing(workspace) ? await accessOf('/payroll/dashboard') : 'ok';
  const screen = adminTranslator(language)('admin.nav.payroll');

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          title={t('payroll.label.payroll')}
          description={t('payroll.label.payrollLead')}
        />

        <FlashBanner flash={flash} language={language} />

        {answeredNothing(workspace) ? (
          <AccessState state={access} language={language} screen={screen} />
        ) : (
          <>
            <PayrollOverview t={t} dashboard={workspace.dashboard} />

            <PayrollBody {...{ t, language, legalEntities, profile, workspace }} />
          </>
        )}

        <WorkspaceBoundaries t={t} />
      </Page>
    </div>
  );
};

export default PayrollPage;
