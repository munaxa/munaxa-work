import type { ReactNode } from 'react';
import type { PendingApprovalView, WorkflowDecisionView } from '@work/workflow/contracts';

import type { Language } from '../shell/locale';
import { count, instant, member, short } from '../workflow/exact';

import { EmptyState, NoteList, Panel, Tile } from '../shell/page-parts';

import {
  Cell,
  DASH,
  Identifier,
  Isolated,
  Plain,
  Row,
  Rows,
  Term,
  type ApprovalsProps,
  type Tone,
} from './frame';
import type { Queue } from './api';

/**
 * What is waiting on the caller, and what they have already answered.
 *
 * **Whose lists these are was decided by the request, not by this screen.** There is no picker, no
 * "viewing as" and no parameter to supply one; a queue endpoint that accepted an identifier would
 * let anybody holding the permission read anybody's queue.
 *
 * **A decision keeps two identities apart and this screen never collapses them.** The actor is who
 * answered; the authority is whose it was. Both come from the API's own `authority` and
 * `onBehalfOfMembershipId` fields, never inferred by comparing identifiers to a step's configured
 * approver — which would guess at exactly the fact an auditor needs to be certain of.
 *
 * **Nobody here is called a manager.** Workflow resolves no reporting line and holds no idea of one;
 * a delegate is somebody Identity says may act, for a period somebody agreed in advance.
 *
 * **A subject is two opaque strings.** Workflow never interprets what a `recruitment.requisition`
 * is, and neither does this screen: the type is the owning module's own word and the identifier is
 * an identifier. Describing a subject in business terms means asking the module that owns it, which
 * is a design question this slice deliberately leaves open.
 */

/** How Workflow's own service-level vocabulary reads at a glance. The meaning stays the module's. */
const SERVICE_LEVEL_TONE: Readonly<Record<string, Tone>> = {
  overdue: 'danger',
  within: 'success',
  none: 'muted',
};

const DECISION_TONE: Readonly<Record<string, Tone>> = {
  approved: 'success',
  rejected: 'danger',
};

/**
 * The three figures the queue opens with, each the server's own.
 *
 * `waiting` is the server's **total** and never the page length: a queue that counted its own rows
 * would tell somebody with three hundred approvals that they have twenty-five. `overdue` counts the
 * rows on this page whose *state the server already decided* — it is a tally of a published word,
 * not a comparison of two instants, and the page it counts is the page it is shown beside.
 */
const OverdueOnThisPage = ({ items }: { readonly items: readonly PendingApprovalView[] }): number =>
  items.filter((step) => step.serviceLevel?.state === 'overdue').length;

const Summary = ({
  t,
  pending,
  decided,
  alsoWaiting = 0,
}: ApprovalsProps & {
  readonly pending: Queue<PendingApprovalView> | undefined;
  readonly decided: Queue<WorkflowDecisionView> | undefined;
  /** Leave and claims waiting for the reader, which never reach Workflow (owner test 10 Dec). */
  readonly alsoWaiting?: number;
}): ReactNode => {
  const overdue = pending === undefined ? undefined : OverdueOnThisPage({ items: pending.items });

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Tile
        icon="hourglass"
        tone="rose"
        label={t('admin.approvals.waiting')}
        value={
          pending === undefined && alsoWaiting === 0
            ? DASH
            : count((pending?.total ?? 0) + alsoWaiting)
        }
      />
      <Tile
        icon="calendarClock"
        tone="amber"
        label={t('workflow.vocabulary.serviceLevelState.overdue')}
        value={overdue === undefined ? DASH : count(overdue)}
      />
      <Tile
        icon="circleCheck"
        tone="lavender"
        label={t('admin.approvals.decidedByYou')}
        value={decided === undefined ? DASH : count(decided.total)}
      />
    </div>
  );
};

/** The API refused this list: said in a panel, never shown as an empty one. */
const QueueRefused = ({ t, title }: ApprovalsProps & { readonly title: string }): ReactNode => (
  <Panel title={title}>
    <p className="text-sm text-muted-foreground">{t('admin.notice.sectionWithheld')}</p>
  </Panel>
);

/**
 * One row of the queue, and the cell that opens it.
 *
 * The workflow's code and the subject say what the person is being asked about; the ordinal says
 * where in the chain they are; the service-level cell is the server's own word about its own target
 * and is one cell rather than four, because a queue is scanned rather than read.
 */
const PendingRow = ({
  t,
  language,
  step,
}: ApprovalsProps & {
  readonly language: Language;
  readonly step: PendingApprovalView;
}): ReactNode => (
  <Row>
    <Cell>
      <a
        href={`/approvals/${step.instanceId}?lang=${language}`}
        className="underline underline-offset-4"
      >
        <Isolated>{step.definitionCode}</Isolated>
      </a>
    </Cell>
    <Cell>
      <Isolated>{step.subjectType}</Isolated>
    </Cell>
    <Identifier value={short(step.subjectId)} />
    <Cell numeric>{count(step.ordinal)}</Cell>
    <Cell>
      <Isolated>{instant(step.startedOn, language)}</Isolated>
    </Cell>
    <Cell>
      <Term
        t={t}
        group="serviceLevelState"
        value={step.serviceLevel?.state}
        tone={SERVICE_LEVEL_TONE[step.serviceLevel?.state ?? 'none']}
      />
    </Cell>
  </Row>
);

export const WaitingSection = ({
  t,
  language,
  pending,
}: ApprovalsProps & {
  readonly language: Language;
  readonly pending: Queue<PendingApprovalView> | undefined;
}): ReactNode => {
  const title = t('admin.approvals.waitingForYou');

  if (pending === undefined) return <QueueRefused t={t} title={title} />;
  if (pending.items.length === 0) {
    return (
      <Panel>
        <EmptyState
          title={t('admin.approvals.nothingWaiting')}
          lead={t('admin.approvals.nothingWaitingLead')}
        />
      </Panel>
    );
  }

  return (
    <Panel
      icon="hourglass"
      title={title}
      actions={
        <span className="text-sm text-muted-foreground">
          {count(pending.items.length)} / <Isolated>{count(pending.total)}</Isolated>
        </span>
      }
    >
      <Rows
        headings={[
          t('workflow.label.definitionCode'),
          t('workflow.label.subjectType'),
          t('workflow.label.subjectId'),
          t('workflow.label.ordinal'),
          t('workflow.label.startedOn'),
          t('workflow.label.serviceLevelState'),
        ]}
        numeric={[3]}
      >
        {pending.items.map((step) => (
          <PendingRow key={step.stepId} t={t} language={language} step={step} />
        ))}
      </Rows>

      <p className="text-xs text-muted-foreground">{t('workflow.notice.queueIsAmbient')}</p>
    </Panel>
  );
};

/** One decision the caller made, with the actor and the authority kept apart. */
const DecidedRow = ({
  t,
  language,
  decision,
}: ApprovalsProps & {
  readonly language: Language;
  readonly decision: WorkflowDecisionView;
}): ReactNode => (
  <Row>
    <Cell>
      <Term
        t={t}
        group="decision"
        value={decision.decision}
        tone={DECISION_TONE[decision.decision]}
      />
    </Cell>
    {/* Who acted. On a delegated decision this is the delegate, never the approver. */}
    <Identifier value={member(decision.decidedByMembershipId)} />
    <Cell>
      <Plain t={t} group="authority" value={decision.authority} />
    </Cell>
    {/* Whose authority. Absent on a direct decision, and rendered as absent rather than filled in
        from the actor — the two questions have two answers. */}
    <Identifier value={member(decision.onBehalfOfMembershipId)} />
    <Cell>
      <Isolated>{instant(decision.decidedOn, language)}</Isolated>
    </Cell>
    <Cell>{decision.comment === undefined ? DASH : <Isolated>{decision.comment}</Isolated>}</Cell>
  </Row>
);

export const DecidedSection = ({
  t,
  language,
  decided,
}: ApprovalsProps & {
  readonly language: Language;
  readonly decided: Queue<WorkflowDecisionView> | undefined;
}): ReactNode => {
  const title = t('admin.approvals.decidedByYou');

  if (decided === undefined) return <QueueRefused t={t} title={title} />;
  if (decided.items.length === 0) {
    return (
      <Panel icon="circleCheck" title={title}>
        <p className="text-sm text-muted-foreground">{t('admin.approvals.nothingDecided')}</p>
      </Panel>
    );
  }

  return (
    <Panel
      icon="circleCheck"
      title={title}
      actions={
        <span className="text-sm text-muted-foreground">
          {count(decided.items.length)} / <Isolated>{count(decided.total)}</Isolated>
        </span>
      }
    >
      <Rows
        headings={[
          t('workflow.label.decision'),
          t('workflow.label.decidedBy'),
          t('workflow.label.authority'),
          t('workflow.label.onBehalfOf'),
          t('workflow.label.decidedOn'),
          t('workflow.label.comment'),
        ]}
      >
        {decided.items.map((decision) => (
          <DecidedRow key={decision.decisionId} t={t} language={language} decision={decision} />
        ))}
      </Rows>

      <p className="text-xs text-muted-foreground">{t('workflow.notice.commentOnDecision')}</p>
    </Panel>
  );
};

export const QueueSummary = Summary;

/**
 * What this screen does not do, said rather than left as an absence.
 *
 * Every line is a boundary this repository holds today. A reader who cannot decide an approval here
 * needs to know that the capability exists and where it is, not to conclude the product forgot it.
 */
const BOUNDARIES = [
  'admin.approvals.decidingIsApi',
  'admin.approvals.subjectIsOpaque',
  'admin.approvals.membershipsAreIdentifiers',
  'admin.approvals.onlyRecruitmentRaises',
  'admin.notice.readOnly',
] as const;

export const BoundariesNote = ({ t }: ApprovalsProps): ReactNode => (
  <Panel icon="info" title={t('admin.approvals.boundaries')}>
    <NoteList items={BOUNDARIES.map((key) => t(key))} />
  </Panel>
);
