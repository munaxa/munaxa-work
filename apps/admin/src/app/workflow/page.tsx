import type { ReactNode } from 'react';

import { loadWaiting } from '../../home/waiting';
import { loadStandIns } from '../../leave/stand-in-data';
import { StandInForm, StandInList } from '../../leave/stand-ins';
import { jobLookup } from '../../shell/choices';
import { FlashBanner, ReadOnlyNote } from '../../shell/form-kit';
import type { Language, Translate } from '../../shell/locale';
import { PageHeading, PageTabs } from '../../shell/page-tabs';
import { pageContext, today, type SearchParameters } from '../../shell/page-context';
import { holds, type SessionProfile } from '../../shell/session-profile';
import { StatBoard } from '../../shell/stat-board';
import { loadWorkflow, type WorkflowForDisplay } from '../../workflow/api';
import { ApprovalStatusSection } from '../../workflow/approvals';
import { AwaitingSection, BranchesSection } from '../../workflow/branches';
import { DefinitionsSection, StepsSection, VersionsSection } from '../../workflow/definitions';
import { loadFlows, type Flow } from '../../workflow/flows';
import { FlowRows, OpenedFlow } from '../../workflow/flows-view';
import { ApprovalGroupsSection, GroupMembersSection } from '../../workflow/groups';
import { HistorySection } from '../../workflow/history';
import { InstanceStepsSection, InstancesSection } from '../../workflow/instances';
import { directionOf, translator as workflowTranslator } from '../../workflow/locale';

/**
 * Settings > Approval workflows (redesigned, owner 13 Dec 2026): every approval the company runs,
 * one row each with its steps as a chain, and tabs for Approval groups, Running now, History and
 * Stand-ins (approvers' stand-ins moved here from their own menu line).
 *
 * Opening a flow (`?flow=`) shows its steps top to bottom with where they are changed beside it.
 * Every rule stays in the API: leave steps are changed on the leave rule, claim steps on the claim
 * type, and the fixed approvals (pay changes, payroll runs, punch fixes, letters) are shown as the
 * rules they are. Time limits per step are not kept anywhere yet, so none is shown.
 */

const TABS = ['workflows', 'groups', 'running', 'history', 'standins'] as const;
type Tab = (typeof TABS)[number];

const tabOf = (asked: string | undefined): Tab => TABS.find((one) => one === asked) ?? 'workflows';

interface Shared {
  readonly t: Translate;
  readonly wt: Translate;
  readonly language: Language;
  readonly back: string;
  readonly profile: SessionProfile | undefined;
}

type StandIns = Awaited<ReturnType<typeof loadStandIns>>;

const Figures = ({
  t,
  language,
  flows,
  workflow,
  waiting,
}: Shared & {
  readonly flows: readonly Flow[];
  readonly workflow: WorkflowForDisplay;
  readonly waiting: number | undefined;
}): ReactNode => (
  <StatBoard
    lead={{
      key: 'waiting',
      label: t('admin.flows.board.waiting'),
      value: waiting,
      action: { label: t('admin.flows.board.see'), href: `/approvals?lang=${language}` },
    }}
    figures={[
      { key: 'flows', label: t('admin.flows.board.flows'), value: flows.length },
      {
        key: 'groups',
        label: t('admin.flows.board.groups'),
        value: workflow.unavailable ? undefined : workflow.groupsTotal,
        href: `/workflow?tab=groups&lang=${language}`,
      },
      {
        key: 'running',
        label: t('admin.flows.board.running'),
        value: workflow.unavailable ? undefined : workflow.instancesTotal,
        href: `/workflow?tab=running&lang=${language}`,
      },
      {
        key: 'decided',
        label: t('admin.flows.board.decided'),
        value: workflow.unavailable ? undefined : workflow.decidedTotal,
      },
    ]}
  />
);

const Groups = ({
  wt,
  language,
  workflow,
}: Shared & { readonly workflow: WorkflowForDisplay }): ReactNode => (
  <>
    <ApprovalGroupsSection
      t={wt}
      language={language}
      groups={workflow.groups}
      total={workflow.groupsTotal}
    />
    <GroupMembersSection t={wt} language={language} detail={workflow.group} />
  </>
);

const Running = ({
  wt,
  language,
  workflow,
}: Shared & { readonly workflow: WorkflowForDisplay }): ReactNode => {
  const props = { t: wt, language };
  return (
    <>
      <InstancesSection {...props} instances={workflow.instances} total={workflow.instancesTotal} />
      <InstanceStepsSection {...props} detail={workflow.instance} />
      <BranchesSection {...props} tallies={workflow.instance?.tallies ?? []} />
      <AwaitingSection {...props} steps={workflow.instance?.awaitingSteps ?? []} />
      <ApprovalStatusSection {...props} approval={workflow.approval} />
    </>
  );
};

const History = ({
  wt,
  language,
  workflow,
}: Shared & { readonly workflow: WorkflowForDisplay }): ReactNode => {
  const props = { t: wt, language };
  return (
    <>
      <HistorySection {...props} history={workflow.history} total={workflow.historyTotal} />
      <DefinitionsSection
        {...props}
        definitions={workflow.definitions}
        total={workflow.definitionsTotal}
      />
      <VersionsSection {...props} detail={workflow.definition} />
      <StepsSection {...props} detail={workflow.definition} />
    </>
  );
};

const StandInsTab = ({
  t,
  language,
  back,
  profile,
  standIns,
}: Shared & { readonly standIns: StandIns | undefined }): ReactNode => {
  const canChange = holds(profile, 'identity.approval-cover.manage');
  if (standIns === undefined)
    return <p className="text-sm text-muted-foreground">{t('admin.flows.noStandIns')}</p>;
  return (
    <>
      <p className="text-sm text-muted-foreground">{t('admin.standIns.lead')}</p>
      {canChange ? null : <ReadOnlyNote language={language} />}
      <StandInList
        t={t}
        back={back}
        covers={standIns.covers}
        jobs={jobLookup(standIns.people)}
        canChange={canChange}
      />
      {canChange ? (
        <StandInForm
          t={t}
          language={language}
          back={back}
          people={standIns.candidates}
          today={today()}
        />
      ) : null}
    </>
  );
};

interface Loaded {
  readonly flows: readonly Flow[];
  readonly workflow: WorkflowForDisplay;
  readonly waiting: number | undefined;
  readonly standIns: StandIns | undefined;
}

const Unavailable = ({
  wt,
  workflow,
}: Shared & { readonly workflow: WorkflowForDisplay }): ReactNode =>
  workflow.unavailable ? (
    <p role="status" className="text-sm text-muted-foreground">
      {wt('workflow.notice.failed')}
    </p>
  ) : null;

const Body = ({
  shared,
  tab,
  loaded,
}: {
  readonly shared: Shared;
  readonly tab: Tab;
  readonly loaded: Loaded;
}): ReactNode => {
  const workflowTab =
    tab === 'groups'
      ? Groups
      : tab === 'running'
        ? Running
        : tab === 'history'
          ? History
          : undefined;
  if (workflowTab !== undefined) {
    const Section = workflowTab;
    return (
      <>
        <Unavailable {...shared} workflow={loaded.workflow} />
        <Section {...shared} workflow={loaded.workflow} />
      </>
    );
  }
  if (tab === 'standins') return <StandInsTab {...shared} standIns={loaded.standIns} />;
  return (
    <>
      <Figures
        {...shared}
        flows={loaded.flows}
        workflow={loaded.workflow}
        waiting={loaded.waiting}
      />
      <FlowRows t={shared.t} language={shared.language} flows={loaded.flows} />
    </>
  );
};

const load = async (shared: Shared, tab: Tab): Promise<Loaded> => {
  const { t, language, profile } = shared;
  const standIn = tab === 'standins' && holds(profile, 'identity.approval-cover.manage');
  const [flows, workflow, waiting, standIns] = await Promise.all([
    loadFlows(t, language, profile),
    loadWorkflow(),
    tab === 'workflows' ? loadWaiting(profile, language) : Promise.resolve(undefined),
    standIn ? loadStandIns(language, true) : Promise.resolve(undefined),
  ]);
  return { flows, workflow, waiting: waiting?.total, standIns };
};

export default async function WorkflowPage({
  searchParams,
}: {
  readonly searchParams?: Promise<SearchParameters>;
}): Promise<ReactNode> {
  const context = await pageContext('/workflow', searchParams ?? Promise.resolve({}));
  const { language, t, profile, back } = context;
  const shared: Shared = { t, wt: workflowTranslator(language), language, back, profile };
  const tab = tabOf(context.parameter('tab'));
  const loaded = await load(shared, tab);
  const opened = loaded.flows.find((one) => one.key === context.parameter('flow'));
  const tabs = TABS.map((key) => ({
    key,
    label: t(`admin.flows.tab.${key}`),
    href: `/workflow?tab=${key}&lang=${language}`,
  }));

  return (
    <div dir={directionOf(language)} lang={language} className="flex flex-col gap-6 p-8">
      <PageHeading
        title={opened === undefined ? t('admin.flows.title') : opened.title}
        lead={opened === undefined ? t('admin.flows.lead') : t('admin.flows.openedLead')}
      />
      <FlashBanner flash={context.flash} language={language} />
      {opened === undefined ? (
        <>
          <PageTabs label={t('admin.flows.tab.label')} tabs={tabs} current={tab} />
          <Body shared={shared} tab={tab} loaded={loaded} />
        </>
      ) : (
        <OpenedFlow
          t={t}
          language={language}
          back={back}
          flow={opened}
          canChangeLeave={holds(profile, 'leave.policy.publish')}
          canSetLimit={holds(profile, 'leave.policy.manage')}
        />
      )}
    </div>
  );
}
