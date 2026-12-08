import type { Command, CommandHandler } from '@work/kernel';

import { decideLeaveRequestHandler, type LeaveRequestDecided } from './decision.use-case.js';
import {
  raiseLeaveRequestHandler,
  submitLeaveRequestHandler,
  type LeaveRequestRaised,
  type LeaveRequestSubmitted,
  type RaiseLeaveRequestCommand,
} from './request.use-case.js';
import {
  cancelLeaveRequestHandler,
  withdrawLeaveRequestHandler,
  type LeaveRequestCancelled,
  type LeaveRequestWithdrawn,
} from './cancellation.use-case.js';
import { notFound, refusedBy } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import { audienceOf, teamOf } from './self-service-queries.js';
import type { LeaveRejection } from '../domain/leave-rejection.js';
import type { Decision } from '../domain/leave-vocabulary.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * An employee raising, submitting and withdrawing their own leave, and a line manager deciding a
 * direct report's.
 *
 * **Each command is the register's command with the "who" taken away from the caller.** Raising
 * one's own leave is `leave.raise-request` with `employmentId` set to the caller's own primary
 * employment; deciding a report's is `leave.decide-request` once the request is known to belong to
 * somebody reporting to the caller today. The domain rules — overlap, balance, blackout, policy,
 * self-approval, distinct approvers — are the register's own, because these handlers call its
 * `handle` rather than copying it.
 *
 * **Self-approval stays refused three times over.** The caller's own employment is never in their
 * own team, the domain refuses a decider equal to the requester, and the database refuses the row.
 */

/**
 * The fields of a leave request an employee chooses. Everything but whose it is, and no attachment
 * reference: Leave verifies nothing about a reference, so on a self-service request any string
 * would satisfy a type that requires a document. Those requests go through HR until Documents can
 * vouch for the file (security review M1).
 */
export type OwnRequestFields = Omit<
  RaiseLeaveRequestCommand,
  'commandName' | 'employmentId' | 'attachmentReference'
>;

export interface RaiseOwnLeaveRequest extends Command, OwnRequestFields {
  readonly commandName: 'leave.raise-own-request';
}

export const raiseOwnLeaveRequestHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<RaiseOwnLeaveRequest, LeaveRequestRaised> => ({
  commandName: 'leave.raise-own-request',
  permission: LeavePermissions.requestOwn,

  handle: async (command) => {
    const own = await audienceOf(dependencies).ownEmployment();

    if (own === undefined) return refusedBy<LeaveRequestRaised>(noEmployment());

    // Dropped here as well as at the edge: a caller that reaches the dispatcher another way must
    // not get an unverified reference counted as a document either.
    const {
      commandName: _own,
      attachmentReference: _unverified,
      ...fields
    } = command as RaiseOwnLeaveRequest & { readonly attachmentReference?: string };

    return raiseLeaveRequestHandler(dependencies).handle({
      ...fields,
      commandName: 'leave.raise-request',
      employmentId: own,
    });
  },
});

export interface SubmitOwnLeaveRequest extends Command {
  readonly commandName: 'leave.submit-own-request';
  readonly leaveRequestId: string;
  readonly expectedVersion: number;
}

export const submitOwnLeaveRequestHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<SubmitOwnLeaveRequest, LeaveRequestSubmitted> => ({
  commandName: 'leave.submit-own-request',
  permission: LeavePermissions.requestOwn,

  handle: async (command) => {
    const mine = await isOwn(dependencies, command.leaveRequestId);

    if (!mine) return notFound<LeaveRequestSubmitted>('leave request');

    return submitLeaveRequestHandler(dependencies).handle({
      commandName: 'leave.submit-request',
      leaveRequestId: command.leaveRequestId,
      expectedVersion: command.expectedVersion,
    });
  },
});

export interface WithdrawOwnLeaveRequest extends Command {
  readonly commandName: 'leave.withdraw-own-request';
  readonly leaveRequestId: string;
  readonly expectedVersion: number;
}

export const withdrawOwnLeaveRequestHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<WithdrawOwnLeaveRequest, LeaveRequestWithdrawn> => ({
  commandName: 'leave.withdraw-own-request',
  permission: LeavePermissions.requestOwn,

  handle: async (command) => {
    const mine = await isOwn(dependencies, command.leaveRequestId);

    if (!mine) return notFound<LeaveRequestWithdrawn>('leave request');

    return withdrawLeaveRequestHandler(dependencies).handle({
      commandName: 'leave.withdraw-request',
      leaveRequestId: command.leaveRequestId,
      expectedVersion: command.expectedVersion,
    });
  },
});

export interface CancelOwnLeaveRequest extends Command {
  readonly commandName: 'leave.cancel-own-request';
  readonly leaveRequestId: string;
  readonly expectedVersion: number;
}

/** Why an employee cancels their own approved leave: they came to work after all. */
export const CAME_TO_WORK = 'came-to-work';

/**
 * An employee cancels their own **approved** leave because they came to work after all (owner, 8
 * Dec 2026). The days go back to their balance, exactly as when HR cancels (a reversal, never a
 * deletion). Only before the leave starts or on its first day (security review M-1): once a day of
 * it has passed, cancelling would give back days the employee did take, so leave already under way
 * or ended is HR's to cancel after checking the attendance (the "Cancel" in the admin site).
 */
export const cancelOwnLeaveRequestHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<CancelOwnLeaveRequest, LeaveRequestCancelled> => ({
  commandName: 'leave.cancel-own-request',
  permission: LeavePermissions.requestOwn,

  handle: async (command) => {
    const own = await audienceOf(dependencies).ownEmployment();

    if (own === undefined) return notFound<LeaveRequestCancelled>('leave request');
    const found = await dependencies.unitOfWork.execute((transaction) =>
      dependencies.stores.requests.byId(transaction, command.leaveRequestId),
    );

    if (found === undefined || found.employmentId !== own) {
      return notFound<LeaveRequestCancelled>('leave request');
    }
    if (found.state !== 'approved') {
      return refusedBy<LeaveRequestCancelled>(notApproved());
    }
    if (found.fromDate < civilToday(dependencies.clock.now())) {
      return refusedBy<LeaveRequestCancelled>(alreadyEnded());
    }
    return cancelLeaveRequestHandler(dependencies).handle({
      commandName: 'leave.cancel-request',
      leaveRequestId: command.leaveRequestId,
      reasonCode: CAME_TO_WORK,
      expectedVersion: command.expectedVersion,
    });
  },
});

/**
 * Today's date where the company is. Amman and Riyadh are UTC+3 all year; a day later than UTC is
 * the generous side, so an employee in the morning of their leave day can still cancel it.
 */
const civilToday = (now: Date): string =>
  new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

const notApproved = (): LeaveRejection => ({
  reason: 'leave_not_approved',
  messageKey: 'leave.rejection.leave_not_approved',
});

const alreadyEnded = (): LeaveRejection => ({
  reason: 'leave_already_ended',
  messageKey: 'leave.rejection.leave_already_ended',
});

export interface DecideTeamLeaveRequest extends Command {
  readonly commandName: 'leave.decide-team-request';
  readonly leaveRequestId: string;
  readonly decision: Decision;
  readonly comment?: string;
  readonly expectedVersion: number;
}

export const decideTeamLeaveRequestHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<DecideTeamLeaveRequest, LeaveRequestDecided> => ({
  commandName: 'leave.decide-team-request',
  permission: LeavePermissions.approveTeam,

  handle: async (command) => {
    // The team first, then the request: both outcomes cost the same reads, so the time a refusal
    // takes does not say whether the identifier exists (security review L1).
    const team = await teamOf(dependencies);
    const employmentId = await employmentOf(dependencies, command.leaveRequestId);

    if (employmentId === undefined || !team.includes(employmentId)) {
      return notFound<LeaveRequestDecided>('leave request');
    }

    return decideLeaveRequestHandler(dependencies).handle({
      commandName: 'leave.decide-request',
      leaveRequestId: command.leaveRequestId,
      decision: command.decision,
      expectedVersion: command.expectedVersion,
      // The team screen is the direct manager's door, and only that step's.
      step: 'line_manager',
      ...(command.comment === undefined ? {} : { comment: command.comment }),
    });
  },
});

/** Whose employment a request was raised for. An employment never changes under a request. */
const employmentOf = (
  dependencies: LeaveDependencies,
  leaveRequestId: string,
): Promise<string | undefined> =>
  dependencies.unitOfWork.execute(
    async (transaction) =>
      (await dependencies.stores.requests.byId(transaction, leaveRequestId))?.employmentId,
  );

const isOwn = async (dependencies: LeaveDependencies, leaveRequestId: string): Promise<boolean> => {
  const own = await audienceOf(dependencies).ownEmployment();

  if (own === undefined) return false;
  return (await employmentOf(dependencies, leaveRequestId)) === own;
};

/** The caller holds no linked employment, so there is nobody for "my" leave to belong to. */
const noEmployment = (): LeaveRejection => ({
  reason: 'no_linked_employment',
  messageKey: 'leave.rejection.no_linked_employment',
});
