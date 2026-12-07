import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
} from '@work/kernel';

import { openAdvance, type AdvanceState } from '../domain/advance.js';
import { isoOf } from '../domain/leave-year.js';
import { currentActor, currentTenant, notFound, refusedBy } from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * HR opening part of next year's leave for one person, closing it again, and listing what is open
 * (owner ask, 7 Dec 2026; `domain/advance.ts`).
 *
 * Behind `leave.adjust`, the HR officer's and HR manager's permission for moving a balance by hand:
 * letting somebody go below zero is the same kind of act, and it needs the same people. Opening
 * again replaces what was open; nothing here writes to the ledger.
 */

export interface OpenLeaveAdvance extends Command {
  readonly commandName: 'leave.open-advance';
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly allowedMinutes: number;
  readonly note: string;
}

export interface CloseLeaveAdvance extends Command {
  readonly commandName: 'leave.close-advance';
  readonly employmentId: string;
  readonly leaveTypeId: string;
}

export interface AdvanceChanged {
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly allowedMinutes: number;
}

export const openLeaveAdvanceHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<OpenLeaveAdvance, AdvanceChanged> => ({
  commandName: 'leave.open-advance',
  permission: LeavePermissions.adjust,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const now = dependencies.clock.now();
      const type = await dependencies.stores.types.byId(transaction, command.leaveTypeId);
      const employment = await dependencies.employment.find(command.employmentId, isoOf(now));

      if (type === undefined) return notFound<AdvanceChanged>('leave type');
      if (employment === undefined) return notFound<AdvanceChanged>('employment');

      const opened = openAdvance(
        {
          tenantId: currentTenant(),
          employmentId: command.employmentId,
          leaveTypeId: command.leaveTypeId,
          allowedMinutes: command.allowedMinutes,
          note: command.note,
          openedBy: currentActor(),
        },
        now,
      );

      if (!opened.ok) return refusedBy<AdvanceChanged>(opened.error);

      const existing = await dependencies.stores.advances.current(
        transaction,
        command.employmentId,
        command.leaveTypeId,
      );

      if (existing !== undefined) {
        await dependencies.stores.advances.close(transaction, existing.id, now);
      }
      await dependencies.stores.advances.insert(transaction, opened.value);

      return success({
        employmentId: command.employmentId,
        leaveTypeId: command.leaveTypeId,
        allowedMinutes: opened.value.allowedMinutes,
      });
    }),
});

export const closeLeaveAdvanceHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<CloseLeaveAdvance, AdvanceChanged> => ({
  commandName: 'leave.close-advance',
  permission: LeavePermissions.adjust,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const existing = await dependencies.stores.advances.current(
        transaction,
        command.employmentId,
        command.leaveTypeId,
      );

      if (existing === undefined) return notFound<AdvanceChanged>('leave advance');

      await dependencies.stores.advances.close(transaction, existing.id, dependencies.clock.now());
      return success({
        employmentId: command.employmentId,
        leaveTypeId: command.leaveTypeId,
        allowedMinutes: 0,
      });
    }),
});

export interface ListLeaveAdvances extends Query {
  readonly queryName: 'leave.advances';
  readonly employmentId?: string;
}

export interface LeaveAdvanceView {
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly allowedMinutes: number;
  readonly note: string;
  readonly openedBy: string;
  readonly openedAt: string;
  /** Last day it counts (ISO date); after it the allowance ends by itself. */
  readonly endsOn: string;
}

const viewOf = (state: AdvanceState): LeaveAdvanceView => ({
  employmentId: state.employmentId,
  leaveTypeId: state.leaveTypeId,
  allowedMinutes: state.allowedMinutes,
  note: state.note,
  openedBy: state.openedBy,
  openedAt: state.openedAt.toISOString(),
  endsOn: state.endsOn,
});

/**
 * Behind `leave.adjust`, the permission that opens and closes them (security review L-5): the notes
 * say why somebody was let take leave ahead, which is for the people who decide it.
 */
export const listLeaveAdvancesHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ListLeaveAdvances, { readonly items: readonly LeaveAdvanceView[] }> => ({
  queryName: 'leave.advances',
  permission: LeavePermissions.adjust,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const today = isoOf(dependencies.clock.now());
      const open = await dependencies.stores.advances.open(transaction, today, query.employmentId);

      return success({ items: open.map(viewOf) });
    }),
});
