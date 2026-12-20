import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import { recalculateLeaveBalances } from '../../../leave/actions';
import { StepQueue, type StepQueueItem } from '../../../leave/approval-steps';
import { PoliciesView, TypesView } from '../../../leave/definitions-view';
import { todayIn } from '../../../leave/exact';
import { namesOf } from '../../../leave/frame';
import { LeaveShell, LeaveTop, loadLeaveTiles, type LeaveTab } from '../../../leave/leave-frame';
import { leaveTranslator, type Language } from '../../../leave/locale';
import { loadRequestsList, RequestsView, type RequestsList } from '../../../leave/requests-view';
import { NewButton } from '../../../attendance/view-frame';
import { apiRead } from '../../../shell/api-request';
import {
  completeJobs,
  employmentIdsIn,
  jobLookup,
  jobPeople,
  type JobPerson,
} from '../../../shell/choices';
import { InlineAction } from '../../../shell/form-kit';
import { pageContext } from '../../../shell/page-context';
import { AccessState } from '../../../shell/access-state';
import { accessOf } from '../../../shell/screen-access';
import { holds, type SessionProfile } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Leave' };

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

type Translate = ReturnType<typeof leaveTranslator>;
type Queue = { readonly items: readonly StepQueueItem[] } | undefined;

const VIEWS = ['requests', 'waiting', 'types', 'policies'] as const;
type LeaveView = (typeof VIEWS)[number];

const viewOf = (value: string | undefined): LeaveView =>
  VIEWS.find((view) => view === value) ?? 'requests';

/** What waits on the company doctor's step and on HR's, for whoever holds that door. */
const loadQueues = async (
  profile: SessionProfile | undefined,
): Promise<{ readonly doctor: Queue; readonly hr: Queue }> => {
  const read = (path: string): Promise<Queue> =>
    apiRead<{ readonly items: readonly StepQueueItem[] }>(path);
  const [doctor, hr] = await Promise.all([
    holds(profile, 'leave.approve-medical')
      ? read('/leave/approval-steps/company-doctor/requests')
      : Promise.resolve(undefined),
    holds(profile, 'leave.approve')
      ? read('/leave/approval-steps/hr/requests')
      : Promise.resolve(undefined),
  ]);
  return { doctor, hr };
};

/** Leave > Waiting list: what waits on HR's step and on the company doctor's. */
const WaitingView = ({
  t,
  language,
  back,
  queues,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly queues: { readonly doctor: Queue; readonly hr: Queue };
}): ReactNode =>
  queues.doctor === undefined && queues.hr === undefined ? (
    <p className="rounded-2xl border border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">
      {t('admin.leaveFrame.noQueues')}
    </p>
  ) : (
    <div className="grid gap-6 xl:grid-cols-2">
      {queues.hr === undefined ? null : (
        <StepQueue t={t} language={language} back={back} items={queues.hr.items} step="hr" />
      )}
      {queues.doctor === undefined ? null : (
        <StepQueue
          t={t}
          language={language}
          back={back}
          items={queues.doctor.items}
          step="company_doctor"
        />
      )}
    </div>
  );

/** New request, and Recalculate balances when some wait (nothing else runs it). */
const HeaderActions = ({
  t,
  language,
  profile,
  stale,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: SessionProfile | undefined;
  readonly stale: number | undefined;
}): ReactNode => (
  <>
    {holds(profile, 'leave.manage') && (stale ?? 0) > 0 ? (
      <InlineAction
        action={recalculateLeaveBalances}
        back={`/leave?lang=${language}`}
        fields={{}}
        label={t('admin.leaveSetup.recalculateBalances')}
      />
    ) : null}
    {holds(profile, 'leave.request') ? (
      <NewButton
        href={`/leave/requests/new?lang=${language}`}
        label={t('admin.leaveFrame.newRequest')}
      />
    ) : null}
  </>
);

const loadDefinitions = async (): Promise<{
  readonly types: readonly LeaveTypeView[] | undefined;
  readonly policies: readonly LeavePolicyView[] | undefined;
}> => {
  const [types, policies] = await Promise.all([
    apiRead<{ readonly items: readonly LeaveTypeView[] }>('/leave/types'),
    apiRead<{ readonly items: readonly LeavePolicyView[] }>('/leave/policies'),
  ]);
  return { types: types?.items, policies: policies?.items };
};

/** H-3: when nothing answered, why (signed out, not permitted, unavailable), said once. */
const accessWhenNothing = async (
  counts: { readonly dashboard: unknown },
  definitions: { readonly types: unknown },
): Promise<Awaited<ReturnType<typeof accessOf>> | undefined> =>
  counts.dashboard === undefined && definitions.types === undefined
    ? accessOf('/leave/dashboard')
    : undefined;

/** The open tab's content. */
const LeaveBody = ({
  t,
  language,
  back,
  current,
  queues,
  definitions,
  typeNames,
  profile,
  people,
  list,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly current: LeaveTab;
  readonly queues: { readonly doctor: Queue; readonly hr: Queue };
  readonly definitions: Awaited<ReturnType<typeof loadDefinitions>>;
  readonly typeNames: ReadonlyMap<string, string>;
  readonly profile: SessionProfile | undefined;
  readonly people: ReadonlyMap<string, JobPerson>;
  readonly list: RequestsList | undefined;
}): ReactNode => {
  switch (current) {
    case 'waiting':
      return <WaitingView t={t} language={language} back={back} queues={queues} />;
    case 'types':
      return <TypesView t={t} language={language} types={definitions.types} profile={profile} />;
    case 'policies':
      return (
        <PoliciesView
          t={t}
          language={language}
          policies={definitions.policies}
          typeNames={typeNames}
          profile={profile}
        />
      );
    default:
      return list === undefined ? null : (
        <RequestsView t={t} language={language} jobs={people} typeNames={typeNames} list={list} />
      );
  }
};

/**
 * Leave (owner mockup, 10 Dec 2026): one section with tabs, Requests first. The tiles open the
 * requests behind them; Waiting list, Leave types and Policies are views of this page, and
 * Balances, Leave setup and Overtime and reimbursement are their own pages under the same top.
 * The company doctor, who holds only their own step, sees only what waits on it.
 */
/** Leave types and policies are one page in Settings › Leave (owner, 20 Dec 2026). */
const toSettings = (view: string, language: Language): void => {
  if (view === 'types' || view === 'policies') redirect(`/leave/setup?lang=${language}`);
};

const LeavePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/leave', searchParams);
  const { language, profile, parameter } = context;
  const t = leaveTranslator(language);
  const view = viewOf(parameter('view'));
  toSettings(view, language);
  const today = todayIn(new Date());
  const back = `/leave?${view === 'requests' ? '' : `view=${view}&`}lang=${language}`;
  const [counts, listed, queues, definitions, list] = await Promise.all([
    loadLeaveTiles(today),
    jobPeople(language).then(jobLookup),
    loadQueues(profile),
    loadDefinitions(),
    view === 'requests' ? loadRequestsList(parameter, today) : Promise.resolve(undefined),
  ]);
  // Names for every job on the page, also those the list missed (owner test, 13 Dec 2026).
  const people = await completeJobs(listed, employmentIdsIn([queues, list]), language);
  const doctorOnly = queues.doctor !== undefined && !holds(profile, 'leave.read');
  const typeNames = namesOf(definitions.types, language);
  const current: LeaveTab = doctorOnly ? 'waiting' : view;
  const access = doctorOnly ? undefined : await accessWhenNothing(counts, definitions);
  const nothing = access !== undefined;

  return (
    <LeaveShell language={language}>
      <LeaveTop
        {...{ language, current, profile, today, counts }}
        flash={context.flash}
        bare={doctorOnly || nothing}
        actions={
          <HeaderActions
            t={t}
            language={language}
            profile={profile}
            stale={counts.dashboard?.balancesAwaitingRecalculation}
          />
        }
      />
      {nothing ? (
        <AccessState state={access ?? 'ok'} language={language} screen={t('leave.label.leave')} />
      ) : (
        <LeaveBody
          {...{ t, language, back, queues, definitions, typeNames, profile, list }}
          current={current}
          people={people}
        />
      )}
    </LeaveShell>
  );
};

export default LeavePage;
