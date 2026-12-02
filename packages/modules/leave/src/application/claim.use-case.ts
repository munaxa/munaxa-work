import {
  success,
  uuidV7,
  type Command,
  type CommandHandler,
  type HandlerFailure,
  type Result,
  type Transaction,
} from '@work/kernel';

import {
  boundedText,
  checkedAmount,
  checkedClaimDate,
  checkedOvertime,
  claimRefusal,
  stateAfter,
  type ClaimState,
  type ClaimTypeState,
} from '../domain/leave-claim.js';
import { isoOf } from '../domain/leave-year.js';
import { stepAwaiting, type ApprovalStep, type Decision } from '../domain/leave-vocabulary.js';
import { claimableAttachment } from './attachment.use-case.js';
import { conflicted, currentActor, currentTenant, notFound, refusedBy } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import { audienceOf, teamOf } from './self-service-queries.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * Asking for overtime or a reimbursement, taking it back, and deciding it (ADR-0087).
 *
 * The employee asks for their own job only; the claim copies its type's steps, so changing a type
 * never re-routes a claim already made. Each step decides only through its own door and in turn:
 * the direct manager from the team screen, the HR officer from the register. Nobody decides their
 * own claim, and nobody decides one claim twice; the database refuses a decision on one's own claim
 * as well.
 */

export interface RaiseOwnClaim extends Command {
  readonly commandName: 'leave.raise-own-claim';
  readonly claimTypeId: string;
  readonly workDate: string;
  readonly startTime?: string;
  readonly endTime?: string;
  readonly amount?: string;
  readonly project?: string;
  readonly note?: string;
  readonly attachmentId?: string;
}

export interface WithdrawOwnClaim extends Command {
  readonly commandName: 'leave.withdraw-own-claim';
  readonly claimId: string;
  readonly expectedVersion: number;
}

export interface DecideClaim<TName extends string = string> extends Command {
  readonly commandName: TName;
  readonly claimId: string;
  readonly decision: Decision;
  readonly comment?: string;
  readonly expectedVersion: number;
}

export interface ClaimChanged {
  readonly claimId: string;
  readonly state: string;
}

type Outcome = Result<ClaimChanged, HandlerFailure>;

const detailsOf = (
  type: ClaimTypeState,
  command: RaiseOwnClaim,
): Result<Partial<ClaimState>, HandlerFailure> => {
  if (type.kind === 'overtime') {
    const times = checkedOvertime(command.startTime, command.endTime);

    return times.ok ? success(times.value) : refusedBy(times.error);
  }

  const currency = type.currency ?? 'JOD';
  const amount = checkedAmount(command.amount, currency);

  return amount.ok ? success({ amount: amount.value, currency }) : refusedBy(amount.error);
};

interface ClaimCheck {
  readonly type: ClaimTypeState;
  readonly command: RaiseOwnClaim;
  readonly employmentId: string;
  readonly today: string;
}

/** The date, the times or amount, and the document, as the type asks for them. */
const checkedClaim = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  check: ClaimCheck,
): Promise<Result<Partial<ClaimState> & { readonly workDate: string }, HandlerFailure>> => {
  const { type, command } = check;
  const date = checkedClaimDate(command.workDate, check.today);
  const details = detailsOf(type, command);

  if (!date.ok) return refusedBy(date.error);
  if (!details.ok) return details;
  if (type.attachmentRequired && command.attachmentId === undefined) {
    return refusedBy(claimRefusal('attachment_required'));
  }
  if (command.attachmentId !== undefined) {
    const usable = await claimableAttachment(
      transaction,
      dependencies,
      command.attachmentId,
      check.employmentId,
    );

    if (!usable.ok) return refusedBy(usable.error);
  }
  return success({ workDate: date.value, ...details.value });
};

const raise = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  command: RaiseOwnClaim,
  employmentId: string,
): Promise<Outcome> => {
  const type = await dependencies.stores.claims.typeById(transaction, command.claimTypeId);

  if (type === undefined || !type.active) return notFound('claim type');

  const now = dependencies.clock.now();
  const checked = await checkedClaim(transaction, dependencies, {
    type,
    command,
    employmentId,
    today: isoOf(now),
  });

  if (!checked.ok) return checked;

  const project = boundedText(command.project, 120);
  const note = boundedText(command.note, 1024);
  const claim: ClaimState = {
    id: uuidV7(now.getTime()),
    tenantId: currentTenant(),
    employmentId,
    claimTypeId: type.id,
    kind: type.kind,
    ...checked.value,
    ...(project === undefined ? {} : { project }),
    ...(note === undefined ? {} : { note }),
    approvalSteps: type.approvalSteps,
    state: 'pending_approval',
    requestedBy: currentActor(),
    requestedAt: now,
    version: 1,
  };

  await dependencies.stores.claims.insert(transaction, claim);
  if (
    command.attachmentId !== undefined &&
    !(await dependencies.stores.attachments.claimForClaim(
      transaction,
      command.attachmentId,
      claim.id,
    ))
  ) {
    throw new Error('The attachment was taken by another request at the same moment.');
  }
  return success({ claimId: claim.id, state: claim.state });
};

export const raiseOwnClaimHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<RaiseOwnClaim, ClaimChanged> => ({
  commandName: 'leave.raise-own-claim',
  permission: LeavePermissions.requestOwn,

  handle: async (command) => {
    const own = await audienceOf(dependencies).ownEmployment();

    if (own === undefined) return notFound('employment');
    return dependencies.unitOfWork.execute((transaction) =>
      raise(transaction, dependencies, command, own),
    );
  },
});

export const withdrawOwnClaimHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<WithdrawOwnClaim, ClaimChanged> => ({
  commandName: 'leave.withdraw-own-claim',
  permission: LeavePermissions.requestOwn,

  handle: async (command) => {
    const own = await audienceOf(dependencies).ownEmployment();

    return dependencies.unitOfWork.execute(async (transaction): Promise<Outcome> => {
      const claim = await dependencies.stores.claims.byId(transaction, command.claimId);

      if (claim === undefined || own === undefined || claim.employmentId !== own) {
        return notFound('claim');
      }
      if (claim.state !== 'pending_approval') return refusedBy(claimRefusal('claim_not_pending'));

      const withdrawn: ClaimState = { ...claim, state: 'withdrawn' };

      if (
        !(await dependencies.stores.claims.update(transaction, withdrawn, command.expectedVersion))
      ) {
        return conflicted('The claim changed meanwhile. Reload and try again.');
      }
      return success({ claimId: claim.id, state: withdrawn.state });
    });
  },
});

const decide = async (
  transaction: Transaction,
  dependencies: LeaveDependencies,
  claim: ClaimState,
  step: ApprovalStep,
  command: DecideClaim,
): Promise<Outcome> => {
  const decider = currentActor();
  const own = await audienceOf(dependencies).ownEmployment();
  const decided = await dependencies.stores.claims.decisions(transaction, claim.id);

  if (claim.state !== 'pending_approval') return refusedBy(claimRefusal('claim_not_pending'));
  if (decider === claim.requestedBy || own === claim.employmentId) {
    return refusedBy(claimRefusal('self_approval_not_permitted'));
  }
  if (decided.some((one) => one.decidedBy === decider)) {
    return refusedBy(claimRefusal('already_decided_by_this_approver'));
  }
  if (stepAwaiting(claim.approvalSteps, decided.length) !== step) {
    return refusedBy(claimRefusal('not_your_approval_step'));
  }

  const now = dependencies.clock.now();
  const comment = boundedText(command.comment, 1024);
  const sequence = decided.length + 1;

  await dependencies.stores.claims.insertDecision(transaction, {
    id: uuidV7(now.getTime()),
    tenantId: currentTenant(),
    claimId: claim.id,
    sequence,
    step,
    decision: command.decision,
    decidedBy: decider,
    requestedBy: claim.requestedBy,
    ...(comment === undefined ? {} : { comment }),
    decidedAt: now,
  });

  const next: ClaimState = { ...claim, state: stateAfter(claim, command.decision, sequence) };

  if (!(await dependencies.stores.claims.update(transaction, next, command.expectedVersion))) {
    throw new Error('The claim changed meanwhile.');
  }
  return success({ claimId: claim.id, state: next.state });
};

/** The direct manager's door: only a direct report's claim, only on the manager's step. */
export const decideTeamClaimHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<DecideClaim<'leave.decide-team-claim'>, ClaimChanged> => ({
  commandName: 'leave.decide-team-claim',
  permission: LeavePermissions.approveTeam,

  handle: async (command) => {
    const team = await teamOf(dependencies);

    return dependencies.unitOfWork.execute(async (transaction): Promise<Outcome> => {
      const claim = await dependencies.stores.claims.byId(transaction, command.claimId);

      if (claim === undefined || !team.includes(claim.employmentId)) return notFound('claim');
      return decide(transaction, dependencies, claim, 'line_manager', command);
    });
  },
});

/** The HR officer's door, on the HR step. */
export const decideClaimHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<DecideClaim<'leave.decide-claim'>, ClaimChanged> => ({
  commandName: 'leave.decide-claim',
  permission: LeavePermissions.approve,

  handle: (command) =>
    dependencies.unitOfWork.execute(async (transaction): Promise<Outcome> => {
      const claim = await dependencies.stores.claims.byId(transaction, command.claimId);

      if (claim === undefined) return notFound('claim');
      return decide(transaction, dependencies, claim, 'hr', command);
    }),
});
