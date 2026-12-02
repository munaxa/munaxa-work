import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader, Stack } from '@munaxa/ui';
import { AccessState } from '../../../shell/access-state';
import { translator as adminTranslator } from '../../../shell/locale';
import { accessOf } from '../../../shell/screen-access';
import { employmentNames } from '../../../shell/choices';
import { FlashBanner, InlineAction } from '../../../shell/form-kit';
import { recalculateLeaveBalances } from '../../../leave/actions';
import { HeaderLinks } from '../../../shell/header-links';
import { pageContext } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

import { loadLeaveRegister, registerAnsweredNothing } from '../../../leave/api';
import { directionOf, leaveTranslator, type Language } from '../../../leave/locale';
import {
  BalancesSection,
  LeaveOverview,
  ReconciliationSection,
  RegisterBoundaries,
  RequestsSection,
} from '../../../leave/register';
import { namesOf } from '../../../leave/frame';
import { AccrualRunsSection, PoliciesSection, TypesSection } from '../../../leave/configuration';

/**
 * Leave, as work rather than as eleven cards.
 *
 * The screen this replaced stacked eleven `Card`s down one column in the order the reads happened
 * to be issued, showed five rows of two hundred and sixty-eight requests with nothing saying so,
 * rendered every employment as the same eight truncated characters, and opened nothing at all. The
 * order here is an administrator's own: what leave is doing, what has been asked for, what the
 * balances behind it are, what is quietly not being recalculated, and only then the configuration
 * those balances are produced from.
 *
 * **Every figure is the server's.** The five overview figures are the dashboard's own counts, the
 * totals beside each section are `PagedResult.total`, and every duration is the minutes Leave
 * published.
 *
 * **Refused, empty and populated are three answers, and two permissions make the distinction
 * real.** The requests answer to `leave.read` and the balances to `leave.balance.read`, so a caller
 * holding one and not the other gets a page that says which half was withheld — and when not one
 * read answered, the page says so once rather than seven times.
 *
 * **`?lang=ar`** switches language *and* direction together.
 *
 * **It offers no control.** Raising, submitting, withdrawing, amending, approving, rejecting,
 * adjusting and recalculating are writes, and a request from this portal carries no principal, so a
 * button here would post unauthenticated and answer 401.
 */

export const metadata: Metadata = { title: 'Leave' };

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const RegisterBody = ({
  t,
  language,
  register,
  names,
  people,
}: {
  readonly t: ReturnType<typeof leaveTranslator>;
  readonly language: Language;
  readonly register: Awaited<ReturnType<typeof loadLeaveRegister>>;
  readonly names: ReadonlyMap<string, string>;
  readonly people: ReadonlyMap<string, string>;
}): ReactNode => (
  <Stack gap={8}>
    <RequestsSection t={t} language={language} requests={register.requests} people={people} />
    <BalancesSection
      t={t}
      language={language}
      balances={register.balances}
      names={names}
      people={people}
    />
    <ReconciliationSection t={t} language={language} reconciliation={register.reconciliation} />
    <TypesSection t={t} language={language} types={register.types} />
    <PoliciesSection t={t} language={language} policies={register.policies} />
    <AccrualRunsSection t={t} language={language} runs={register.accrualRuns} />
  </Stack>
);

/**
 * Nothing else runs Leave's recalculation: without this button every balance stays at its last
 * calculation (0 for a new company) after days are given or taken. Shown only when some wait.
 */
const Recalculate = ({
  t,
  language,
}: {
  readonly t: ReturnType<typeof leaveTranslator>;
  readonly language: Language;
}): ReactNode => (
  <div>
    <InlineAction
      action={recalculateLeaveBalances}
      back={`/leave?lang=${language}`}
      fields={{}}
      label={t('admin.leaveSetup.recalculateBalances')}
      variant="default"
    />
  </div>
);

const LeavePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/leave', searchParams);
  const { language, profile } = context;
  const t = leaveTranslator(language);
  const [register, people] = await Promise.all([loadLeaveRegister(), employmentNames(language)]);
  const canSetUp = ['leave.policy.manage', 'leave.policy.publish', 'leave.entitlement.manage'].some(
    (permission) => holds(profile, permission),
  );
  const canRaise = holds(profile, 'leave.request');
  const stale = register.dashboard?.balancesAwaitingRecalculation ?? 0;
  // H-3: when nothing answered, say why — signed out, not permitted, or unavailable — rather than
  // always "not signed in".
  const access = registerAnsweredNothing(register) ? await accessOf('/leave/dashboard') : 'ok';
  const screen = adminTranslator(language)('admin.nav.leave');
  const names = namesOf(register.types, language);

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          title={t('leave.label.leave')}
          description={t('leave.label.leaveLead')}
          actions={
            <HeaderLinks
              links={[
                canRaise && {
                  href: `/leave/requests/new?lang=${language}`,
                  label: t('admin.leaveRequest.title'),
                  primary: true,
                },
                canSetUp && {
                  href: `/leave/setup?lang=${language}`,
                  label: t('admin.leaveSetup.title'),
                },
              ]}
            />
          }
        />

        <FlashBanner flash={context.flash} language={language} />

        {registerAnsweredNothing(register) ? (
          <AccessState state={access} language={language} screen={screen} />
        ) : (
          <>
            <LeaveOverview t={t} dashboard={register.dashboard} />
            {holds(profile, 'leave.manage') && stale > 0 ? (
              <Recalculate t={t} language={language} />
            ) : null}

            <RegisterBody
              t={t}
              language={language}
              register={register}
              names={names}
              people={people}
            />
          </>
        )}

        <RegisterBoundaries t={t} />
      </Page>
    </div>
  );
};

export default LeavePage;
