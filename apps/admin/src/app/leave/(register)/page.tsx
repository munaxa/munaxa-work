import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader, Stack } from '@munaxa/ui';
import { AccessState } from '../../../shell/access-state';
import { translator as adminTranslator } from '../../../shell/locale';
import { accessOf } from '../../../shell/screen-access';
import { jobLookup, jobPeople, type JobPerson } from '../../../shell/choices';
import { FlashBanner, InlineAction } from '../../../shell/form-kit';
import { recalculateLeaveBalances } from '../../../leave/actions';
import { HeaderLinks } from '../../../shell/header-links';
import { pageContext } from '../../../shell/page-context';
import { holds, type SessionProfile } from '../../../shell/session-profile';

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
import { StepQueue, type StepQueueItem } from '../../../leave/approval-steps';
import { apiRead } from '../../../shell/api-request';

type Queue = { readonly items: readonly StepQueueItem[] } | undefined;

/** What waits on the company doctor's step and on HR's, for whoever holds that door. */
const loadQueues = async (
  profile: Parameters<typeof holds>[0],
): Promise<{ readonly doctor: Queue; readonly hr: Queue }> => {
  const [doctor, hr] = await Promise.all([
    holds(profile, 'leave.approve-medical')
      ? apiRead<{ readonly items: readonly StepQueueItem[] }>(
          '/leave/approval-steps/company-doctor/requests',
        )
      : Promise.resolve(undefined),
    holds(profile, 'leave.approve')
      ? apiRead<{ readonly items: readonly StepQueueItem[] }>('/leave/approval-steps/hr/requests')
      : Promise.resolve(undefined),
  ]);
  return { doctor, hr };
};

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
  readonly people: ReadonlyMap<string, JobPerson>;
}): ReactNode => (
  <Stack gap={8}>
    <RequestsSection
      t={t}
      language={language}
      requests={register.requests}
      people={people}
      typeNames={names}
    />
    <BalancesSection
      t={t}
      language={language}
      balances={register.balances}
      names={names}
      people={people}
    />
    <ReconciliationSection
      t={t}
      language={language}
      people={people}
      typeNames={namesOf(register.types, language)}
      reconciliation={register.reconciliation}
    />
    <TypesSection t={t} language={language} types={register.types} />
    <PoliciesSection t={t} language={language} policies={register.policies} />
    <AccrualRunsSection
      t={t}
      language={language}
      runs={register.accrualRuns}
      typeNames={namesOf(register.types, language)}
    />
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

/** The register itself, or why it answered nothing. Not shown to the company doctor. */
const Main = ({
  t,
  language,
  register,
  people,
  access,
  screen,
  recalculate,
}: {
  readonly t: ReturnType<typeof leaveTranslator>;
  readonly language: Language;
  readonly register: Awaited<ReturnType<typeof loadLeaveRegister>>;
  readonly people: ReadonlyMap<string, JobPerson>;
  readonly access: Parameters<typeof AccessState>[0]['state'];
  readonly screen: string;
  readonly recalculate: boolean;
}): ReactNode => (
  <>
    {registerAnsweredNothing(register) ? (
      <AccessState state={access} language={language} screen={screen} />
    ) : (
      <>
        <LeaveOverview t={t} dashboard={register.dashboard} />
        {recalculate ? <Recalculate t={t} language={language} /> : null}
        <RegisterBody
          t={t}
          language={language}
          register={register}
          names={namesOf(register.types, language)}
          people={people}
        />
      </>
    )}
    <RegisterBoundaries t={t} />
  </>
);

const Queues = ({
  queues,
  ...rest
}: {
  readonly t: ReturnType<typeof leaveTranslator>;
  readonly language: Language;
  readonly back: string;
  readonly queues: { readonly doctor: Queue; readonly hr: Queue };
}): ReactNode => (
  <>
    {queues.doctor === undefined ? null : (
      <StepQueue {...rest} items={queues.doctor.items} step="company_doctor" />
    )}
    {queues.hr === undefined || queues.hr.items.length === 0 ? null : (
      <StepQueue {...rest} items={queues.hr.items} step="hr" />
    )}
  </>
);

/** Asking for leave, setting it up, and the overtime and reimbursement claims (ADR-0087). */
const headerLinks = (
  profile: SessionProfile | undefined,
  language: Language,
  t: ReturnType<typeof leaveTranslator>,
): Parameters<typeof HeaderLinks>[0]['links'] => {
  const can = (permission: string): boolean => holds(profile, permission);
  return [
    can('leave.request') && {
      href: `/leave/requests/new?lang=${language}`,
      label: t('admin.leaveRequest.title'),
      primary: true,
    },
    ['leave.policy.manage', 'leave.policy.publish', 'leave.entitlement.manage'].some(can) && {
      href: `/leave/setup?lang=${language}`,
      label: t('admin.leaveSetup.title'),
    },
    (can('leave.read') || can('leave.policy.manage')) && {
      href: `/leave/claims?lang=${language}`,
      label: t('admin.claims.title'),
    },
  ];
};

const LeavePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/leave', searchParams);
  const { language, profile } = context;
  const t = leaveTranslator(language);
  const [register, people, queues] = await Promise.all([
    loadLeaveRegister(),
    jobPeople(language).then(jobLookup),
    loadQueues(profile),
  ]);
  // The company doctor holds only their own step: the register is not theirs to see.
  const doctorOnly = queues.doctor !== undefined && !holds(profile, 'leave.read');
  const back = `/leave?lang=${language}`;
  const stale = register.dashboard?.balancesAwaitingRecalculation ?? 0;
  // H-3: when nothing answered, say why — signed out, not permitted, or unavailable — rather than
  // always "not signed in".
  const access = registerAnsweredNothing(register) ? await accessOf('/leave/dashboard') : 'ok';
  const screen = adminTranslator(language)('admin.nav.leave');

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          title={t('leave.label.leave')}
          description={t('leave.label.leaveLead')}
          actions={<HeaderLinks links={headerLinks(profile, language, t)} />}
        />

        <FlashBanner flash={context.flash} language={language} />

        <Queues t={t} language={language} back={back} queues={queues} />

        {doctorOnly ? null : (
          <Main
            t={t}
            language={language}
            register={register}
            people={people}
            access={access}
            screen={screen}
            recalculate={holds(profile, 'leave.manage') && stale > 0}
          />
        )}
      </Page>
    </div>
  );
};

export default LeavePage;
