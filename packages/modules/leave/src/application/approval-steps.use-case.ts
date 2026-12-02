import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type Transaction,
} from '@work/kernel';

import { LeavePolicy } from '../domain/leave-policy.js';
import { withAwaiting } from './awaiting.js';
import { decideLeaveRequestHandler, type LeaveRequestDecided } from './decision.use-case.js';
import { notFound, refusedBy } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import { requestView } from './leave-views.js';
import { audienceOf } from './self-service-queries.js';
import type { LeaveRequestView } from '../contracts/views.js';
import { stepAwaiting, type ApprovalStep, type Decision } from '../domain/leave-vocabulary.js';
import type { LeaveRequestState } from '../domain/leave-request-state.js';
import type { EmploymentSummary } from './leave-audience-port.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * Ordered approval steps (owner decision, 2 Dec 2026): who decides a leave request, in turn.
 *
 * - **Setting a rule's steps** is HR's configuration, behind `leave.policy.publish` because it
 *   decides who may grant paid absence. It applies to requests raised from then on; every request
 *   keeps the steps it was raised with.
 * - **The company doctor's door** (`leave.approve-medical`) sees only the requests waiting on the
 *   doctor's step, and decides only that step. The doctor reads the employee's own note and the
 *   attachment reference, because that is the medical check; nobody else's leave is shown.
 * - **HR's queue** lists what waits on the HR step, so the HR officer sees their turn without
 *   searching the register.
 */

const QUEUE_PAGE = 200;
const QUEUE_SCAN_MAX = 5000;

export interface SetApprovalSteps extends Command {
  readonly commandName: 'leave.set-approval-steps';
  readonly leavePolicyId: string;
  readonly approvalSteps: readonly string[];
  readonly expectedVersion: number;
}

export interface ApprovalStepsSet {
  readonly leavePolicyId: string;
  readonly approvalSteps: readonly ApprovalStep[];
}

export const setApprovalStepsHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<SetApprovalSteps, ApprovalStepsSet> => ({
  commandName: 'leave.set-approval-steps',
  permission: LeavePermissions.policyPublish,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.policies.byId(transaction, command.leavePolicyId);

      if (found === undefined) return notFound<ApprovalStepsSet>('leave policy');

      const routed = LeavePolicy.rehydrate(found).routeThrough(command.approvalSteps);

      if (!routed.ok) return refusedBy<ApprovalStepsSet>(routed.error);

      await dependencies.stores.policies.update(transaction, routed.value, command.expectedVersion);
      return success({ leavePolicyId: found.id, approvalSteps: routed.value.approvalSteps });
    }),
});

export interface StepQueueItem {
  readonly request: LeaveRequestView;
  /** The leave type's name, so a doctor who cannot read the register still sees "Sick leave". */
  readonly leaveTypeName?: Readonly<Record<string, string>>;
  /** Who asked, by name and employment number. Resolved on the server, never from the caller. */
  readonly employee?: EmploymentSummary;
}

export interface StepQueueView {
  readonly items: readonly StepQueueItem[];
}

/** Undecided requests whose turn is `step`, oldest first, with who asked. */
/** Every pending request, page by page, up to a bound no company's queue reaches (review L-1). */
const allPending = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
): Promise<readonly LeaveRequestState[]> => {
  const found: LeaveRequestState[] = [];

  for (let offset = 0; offset < QUEUE_SCAN_MAX; offset += QUEUE_PAGE) {
    const page = await dependencies.stores.requests.search(transaction, {
      state: 'pending_approval',
      limit: QUEUE_PAGE,
      offset,
    });

    found.push(...page.items);
    if (page.items.length < QUEUE_PAGE) break;
  }
  return found;
};

const queueFor = async (
  dependencies: LeaveDependencies,
  step: ApprovalStep,
): Promise<readonly StepQueueItem[]> => {
  // The decider's own leave never waits in their own queue (review M-1).
  const own = await audienceOf(dependencies).ownEmployment();
  const pending = await dependencies.unitOfWork.execute(async (transaction) => {
    const stepped = (await allPending(transaction, dependencies)).filter(
      (one) => one.approvalSteps.includes(step) && one.employmentId !== own,
    );
    const days = await dependencies.stores.requestDays.forRequests(
      transaction,
      stepped.map((one) => one.id),
    );

    const types = new Map<string, Readonly<Record<string, string>>>();

    for (const typeId of new Set(stepped.map((one) => one.leaveTypeId))) {
      const type = await dependencies.stores.types.byId(transaction, typeId);

      if (type !== undefined) types.set(typeId, { en: type.name.en, ar: type.name.ar });
    }
    return {
      types,
      views: stepped.map((one) =>
        requestView(
          one,
          days.filter((day) => day.leaveRequestId === one.id),
        ),
      ),
    };
  });
  const mine = (await withAwaiting(dependencies, pending.views)).filter(
    (one) => one.awaiting === step,
  );
  const people =
    mine.length === 0
      ? []
      : await audienceOf(dependencies).describe([...new Set(mine.map((one) => one.employmentId))]);

  return mine
    .map((request) => {
      const employee = people.find((one) => one.employmentId === request.employmentId);
      const leaveTypeName = pending.types.get(request.leaveTypeId);

      return {
        request,
        ...(employee === undefined ? {} : { employee }),
        ...(leaveTypeName === undefined ? {} : { leaveTypeName }),
      };
    })
    .sort((left, right) => left.request.fromDate.localeCompare(right.request.fromDate));
};

export interface ReadMedicalQueue extends Query {
  readonly queryName: 'leave.medical-queue';
}

export const readMedicalQueueHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadMedicalQueue, StepQueueView> => ({
  queryName: 'leave.medical-queue',
  permission: LeavePermissions.approveMedical,

  handle: async () => success({ items: await queueFor(dependencies, 'company_doctor') }),
});

export interface ReadHrQueue extends Query {
  readonly queryName: 'leave.hr-queue';
}

export const readHrQueueHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadHrQueue, StepQueueView> => ({
  queryName: 'leave.hr-queue',
  permission: LeavePermissions.approve,

  handle: async () => success({ items: await queueFor(dependencies, 'hr') }),
});

export interface DecideMedicalLeaveRequest extends Command {
  readonly commandName: 'leave.decide-medical-request';
  readonly leaveRequestId: string;
  readonly decision: Decision;
  readonly comment?: string;
  readonly expectedVersion: number;
}

export const decideMedicalLeaveRequestHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<DecideMedicalLeaveRequest, LeaveRequestDecided> => ({
  commandName: 'leave.decide-medical-request',
  permission: LeavePermissions.approveMedical,

  handle: async (command) => {
    // Only a request with a doctor's step exists through this door; anything else answers as
    // missing, so the door says nothing about the rest of the register. Turn is checked inside.
    const found = await dependencies.unitOfWork.execute(async (transaction) => {
      const request = await dependencies.stores.requests.byId(transaction, command.leaveRequestId);

      if (request === undefined) return undefined;
      const decided = await dependencies.stores.decisions.forRequest(transaction, request.id);

      return { request, awaiting: stepAwaiting(request.approvalSteps, decided.length) };
    });

    // Past the doctor's turn, or never theirs, the request answers as missing (review nit).
    if (found === undefined || found.awaiting !== 'company_doctor') {
      return notFound<LeaveRequestDecided>('leave request');
    }

    return decideLeaveRequestHandler(dependencies).handle({
      commandName: 'leave.decide-request',
      leaveRequestId: command.leaveRequestId,
      decision: command.decision,
      expectedVersion: command.expectedVersion,
      step: 'company_doctor',
      ...(command.comment === undefined ? {} : { comment: command.comment }),
    });
  },
});
