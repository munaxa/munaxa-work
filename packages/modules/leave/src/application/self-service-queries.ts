import { success, type Query, type QueryHandler } from '@work/kernel';

import { readBalancesHandler, type BalancesView } from './balance-queries.js';
import { listTypesHandler, type TypesView } from './definition-queries.js';
import { withAwaiting } from './awaiting.js';
import { notFound } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import { noAudience, type LeaveAudiencePort } from './leave-audience-port.js';
import {
  readApprovalChainHandler,
  readRequestHandler,
  searchRequestsHandler,
  type RequestsView,
} from './request-queries.js';
import type { LeaveApprovalChainView, LeaveRequestView } from '../contracts/views.js';
import type { LeaveDependencies } from './leave-dependencies.js';
import type { RequestDecisionState } from '../domain/leave-request-state.js';
import { stepAwaiting, type ApprovalStep } from '../domain/leave-vocabulary.js';

/**
 * The employee's own leave, and a line manager's view of their team's.
 *
 * **No query here takes an `employmentId`.** Whose leave is read is decided by the
 * `LeaveAudiencePort`, which resolves the authenticated membership to its primary employment (and,
 * for a manager, to the employments reporting to it) on the server. That is the whole of the access
 * control these handlers add, so it is the one thing they never take from a caller.
 *
 * **They reuse the register's handlers rather than re-implementing them.** Each one narrows the
 * question and then asks the same `handle` the administration screens use, so "my leave" and "the
 * register filtered to me" can never disagree about what a request looks like. The narrower
 * permission is checked by the pipeline before any of this runs; the wider one is never consulted,
 * because these handlers call `handle` directly and the pipeline is not asked twice.
 *
 * **Somebody else's request is not found, not forbidden.** A 403 on a leave request identifier would
 * confirm that somebody asked for leave — on a sick-leave request, close to a health disclosure.
 *
 * **The team view withholds the justification.** A manager deciding whether the rota can spare
 * somebody needs the dates and the type; the requester's own words on a sick-leave request are
 * close to health data and stay with HR's `leave.read` (§30).
 */

const MAX_PAGE = 200;
/** A manager's team is read in one go. A "team" larger than this is a department, and HR's job. */
export const MAX_TEAM = 100;
/** Per report, enough for any realistic queue; bounded so one person cannot make the page unbounded. */
const PER_REPORT = 50;

export const audienceOf = (dependencies: LeaveDependencies): LeaveAudiencePort =>
  dependencies.audience ?? noAudience;

const bounded = (query: { readonly limit?: number; readonly offset?: number }) => ({
  limit: Math.min(MAX_PAGE, Math.max(1, query.limit ?? 50)),
  offset: Math.max(0, query.offset ?? 0),
});

const EMPTY_PAGE: RequestsView = { items: [], total: 0 };

/** The decisions nobody reversed, oldest first: one per approval step decided. */
const inForceInOrder = (
  decisions: readonly RequestDecisionState[],
): readonly RequestDecisionState[] => {
  const reversed = new Set(decisions.flatMap((one) => one.reversesDecisionId ?? []));
  return [...decisions]
    .filter((one) => one.reversesDecisionId === undefined && !reversed.has(one.id))
    .sort((a, b) => a.sequence - b.sequence);
};

/** The decision in force on a request: the latest one nobody reversed. */
const decisionInForce = (
  decisions: readonly RequestDecisionState[],
): RequestDecisionState | undefined => {
  const reversed = new Set(decisions.flatMap((one) => one.reversesDecisionId ?? []));
  return [...decisions]
    .filter((one) => one.reversesDecisionId === undefined && !reversed.has(one.id))
    .sort((a, b) => b.sequence - a.sequence)[0];
};

/**
 * The requester's own requests with the decision in force and the approver's comment (E14), and
 * where the request stands on its approval steps: the step it waits on, and each step decided so
 * far with its answer and time (owner test 5 Dec: the employee sees who approved and who is next).
 * No approver identity or step comment other than the decision in force: the requester learns
 * "Direct manager approved on 5 Dec", not who at HR or the doctor wrote what. Own reads only.
 */
/** Each step decided so far, in order: its answer and time, never who decided. */
const stepAnswers = (
  steps: readonly ApprovalStep[],
  decisions: readonly RequestDecisionState[],
): NonNullable<LeaveRequestView['stepDecisions']> =>
  steps.flatMap((step, index) => {
    const decision = inForceInOrder(decisions)[index];
    return decision === undefined
      ? []
      : [{ step, decision: decision.decision, decidedAt: decision.decidedAt }];
  });

/** The decision in force with the approver's comment, as the requester may read it. */
const ownDecisionOf = (
  found: RequestDecisionState | undefined,
): Pick<LeaveRequestView, 'ownDecision'> =>
  found === undefined
    ? {}
    : {
        ownDecision: {
          decision: found.decision,
          decidedAt: found.decidedAt,
          ...(found.comment === undefined ? {} : { comment: found.comment }),
        },
      };

/** One own request with where it stands, from its decisions. */
const ownStanding = (
  view: LeaveRequestView,
  decisions: readonly RequestDecisionState[],
): LeaveRequestView => {
  const steps = view.approvalSteps ?? [];
  const decided = view.state === 'approved' || view.state === 'rejected';
  const awaiting =
    view.state === 'pending_approval' ? stepAwaiting(steps, decisions.length) : undefined;
  return {
    ...view,
    ...(awaiting === undefined ? {} : { awaiting }),
    ...(steps.length === 0 ? {} : { stepDecisions: stepAnswers(steps, decisions) }),
    ...ownDecisionOf(decided ? decisionInForce(decisions) : undefined),
  };
};

/** Whether a request has anything to look up: decided, or waiting on named steps. */
const needsDecisions = (view: LeaveRequestView): boolean =>
  view.state === 'approved' ||
  view.state === 'rejected' ||
  (view.state === 'pending_approval' && (view.approvalSteps ?? []).length > 0);

const withOwnDecisions = async (
  dependencies: LeaveDependencies,
  views: readonly LeaveRequestView[],
): Promise<readonly LeaveRequestView[]> =>
  dependencies.unitOfWork.execute(async (transaction) => {
    const answered: LeaveRequestView[] = [];
    for (const view of views) {
      answered.push(
        needsDecisions(view)
          ? ownStanding(
              view,
              await dependencies.stores.decisions.forRequest(transaction, view.leaveRequestId),
            )
          : view,
      );
    }
    return answered;
  });

export interface ReadMyRequests extends Query {
  readonly queryName: 'leave.my-requests';
  readonly state?: string;
  readonly limit?: number;
  readonly offset?: number;
}

export const readMyRequestsHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadMyRequests, RequestsView> => ({
  queryName: 'leave.my-requests',
  permission: LeavePermissions.readOwn,

  handle: async (query) => {
    const own = await audienceOf(dependencies).ownEmployment();

    if (own === undefined) return success(EMPTY_PAGE);

    const page = await searchRequestsHandler(dependencies).handle({
      queryName: 'leave.requests',
      employmentId: own,
      ...(query.state === undefined ? {} : { state: query.state }),
      ...bounded(query),
    });
    if (!page.ok) return page;
    return success({
      ...page.value,
      items: await withOwnDecisions(dependencies, page.value.items),
    });
  },
});

export interface ReadMyRequest extends Query {
  readonly queryName: 'leave.my-request';
  readonly leaveRequestId: string;
}

export const readMyRequestHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadMyRequest, LeaveRequestView> => ({
  queryName: 'leave.my-request',
  permission: LeavePermissions.readOwn,

  handle: async (query) => {
    const own = await audienceOf(dependencies).ownEmployment();
    const found = await readRequestHandler(dependencies).handle({
      queryName: 'leave.request',
      leaveRequestId: query.leaveRequestId,
    });

    if (!found.ok) return found;
    if (own === undefined || found.value.employmentId !== own) {
      return notFound<LeaveRequestView>('leave request');
    }
    const [mine] = await withOwnDecisions(dependencies, [found.value]);
    return success(mine ?? found.value);
  },
});

export interface ReadMyBalances extends Query {
  readonly queryName: 'leave.my-balances';
}

export const readMyBalancesHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadMyBalances, BalancesView> => ({
  queryName: 'leave.my-balances',
  permission: LeavePermissions.readOwn,

  handle: async () => {
    const own = await audienceOf(dependencies).ownEmployment();

    if (own === undefined) return success({ items: [], total: 0 });

    return readBalancesHandler(dependencies).handle({
      queryName: 'leave.balances',
      employmentId: own,
      limit: MAX_PAGE,
    });
  },
});

export interface ReadRequestableTypes extends Query {
  readonly queryName: 'leave.requestable-types';
}

/**
 * The leave types an employee may ask for: the published ones. Configuration, not personal data,
 * so it is gated by being able to request at all rather than by the register's `leave.read`.
 */
export const readRequestableTypesHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadRequestableTypes, TypesView> => ({
  queryName: 'leave.requestable-types',
  permission: LeavePermissions.requestOwn,

  handle: () => publishedTypes(dependencies),
});

export interface ReadTeamTypes extends Query {
  readonly queryName: 'leave.team-types';
}

/** The same list for a manager, so a team request can be shown by its type's name. */
export const readTeamTypesHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadTeamTypes, TypesView> => ({
  queryName: 'leave.team-types',
  permission: LeavePermissions.readTeam,

  handle: () => publishedTypes(dependencies),
});

const publishedTypes = async (
  dependencies: LeaveDependencies,
): ReturnType<QueryHandler<ReadRequestableTypes, TypesView>['handle']> => {
  const all = await listTypesHandler(dependencies).handle({ queryName: 'leave.types' });

  if (!all.ok) return all;
  return success({ items: all.value.items.filter((type) => type.status === 'published') });
};

export interface ReadTeamRequests extends Query {
  readonly queryName: 'leave.team-requests';
  readonly state?: string;
}

export const readTeamRequestsHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadTeamRequests, RequestsView> => ({
  queryName: 'leave.team-requests',
  permission: LeavePermissions.readTeam,

  handle: async (query) => {
    const team = (await audienceOf(dependencies).teamEmployments()).slice(0, MAX_TEAM);
    const found: LeaveRequestView[] = [];

    for (const employmentId of team) {
      const page = await searchRequestsHandler(dependencies).handle({
        queryName: 'leave.requests',
        employmentId,
        limit: PER_REPORT,
        ...(query.state === undefined ? {} : { state: query.state }),
      });

      if (!page.ok) return page;
      found.push(...page.value.items);
    }

    // Whose turn it is, worked out once for the whole team rather than once per person.
    const items = (await withAwaiting(dependencies, found)).map(forTeam);

    items.sort((left, right) => left.fromDate.localeCompare(right.fromDate));
    return success({ items, total: items.length });
  },
});

export interface ReadTeamRequest extends Query {
  readonly queryName: 'leave.team-request';
  readonly leaveRequestId: string;
}

export interface TeamRequestView {
  readonly request: LeaveRequestView;
  readonly approvalChain: LeaveApprovalChainView;
}

export const readTeamRequestHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadTeamRequest, TeamRequestView> => ({
  queryName: 'leave.team-request',
  permission: LeavePermissions.readTeam,

  handle: async (query) => {
    // The team first, so a missing identifier and somebody else's request cost the same reads.
    const team = await teamOf(dependencies);
    const found = await readRequestHandler(dependencies).handle({
      queryName: 'leave.request',
      leaveRequestId: query.leaveRequestId,
    });

    if (!found.ok || !team.includes(found.value.employmentId)) {
      return notFound<TeamRequestView>('leave request');
    }

    const chain = await readApprovalChainHandler(dependencies).handle({
      queryName: 'leave.approval-chain',
      leaveRequestId: query.leaveRequestId,
    });

    if (!chain.ok) return chain;
    return success({ request: forTeam(found.value), approvalChain: chain.value });
  },
});

/** The employments reporting to the caller today. The one team read every handler shares. */
export const teamOf = async (dependencies: LeaveDependencies): Promise<readonly string[]> =>
  (await audienceOf(dependencies).teamEmployments()).slice(0, MAX_TEAM);

/**
 * The caller's own direct line, without teams they stand in for: leave documents open on this only,
 * so a stand-in decides a covered team's leave but opens none of its notes (review L-5).
 */
export const directTeamOf = async (dependencies: LeaveDependencies): Promise<readonly string[]> => {
  const audience = audienceOf(dependencies);
  const direct = audience.directReports
    ? await audience.directReports()
    : await audience.teamEmployments();
  return direct.slice(0, MAX_TEAM);
};

/**
 * A request as a manager sees it: an allow-list, so a field added to the view later stays with HR
 * until somebody decides a manager needs it.
 *
 * Withheld: the requester's own words, the reason code and the attachment reference (on sick leave
 * each of them is close to health data, §30), and who cancelled or what it superseded. The manager
 * may open an attached document only where no company doctor checks it (ADR-0086).
 */
const forTeam = (view: LeaveRequestView): LeaveRequestView => ({
  leaveRequestId: view.leaveRequestId,
  employmentId: view.employmentId,
  leaveTypeId: view.leaveTypeId,
  leavePolicyId: view.leavePolicyId,
  fromDate: view.fromDate,
  toDate: view.toDate,
  totalMinutes: view.totalMinutes,
  durationBasis: view.durationBasis,
  state: view.state,
  requestedBy: view.requestedBy,
  requestedAt: view.requestedAt,
  balanceAtRequestMinutes: view.balanceAtRequestMinutes,
  approvalsRequired: view.approvalsRequired,
  ...(view.approvalSteps === undefined ? {} : { approvalSteps: view.approvalSteps }),
  ...(view.awaiting === undefined ? {} : { awaiting: view.awaiting }),
  ...(view.approvedAt === undefined ? {} : { approvedAt: view.approvedAt }),
  ...(view.cancelledAt === undefined ? {} : { cancelledAt: view.cancelledAt }),
  // Whether a document is attached; the direct manager can open it (ADR-0086, owner decision).
  hasDocument: view.hasDocument === true,
  version: view.version,
  days: view.days,
});
