import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
} from '@work/kernel';

import { LeaveEvents, leaveEvent } from '../domain/leave-events.js';
import { setPersonalDays, type PersonalDaysState } from '../domain/personal-days.js';
import { isoOf } from '../domain/leave-year.js';
import { withYearlyDays, type YearlyDaysChange } from '../domain/yearly-days.js';
import type { LeavePolicyState } from '../domain/leave-policy.js';
import {
  currentActor,
  currentTenant,
  notFound,
  originOfCurrentRequest,
  refusedBy,
} from './leave-context.js';
import { LeavePermissions } from './leave-permissions.js';
import { audienceOf } from './self-service-queries.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * Yearly leave days (owner asks, 7 Dec 2026; `domain/yearly-days.ts`, `domain/personal-days.ts`).
 *
 * The bands and the carry-over are the rule, behind `leave.policy.manage` (organisation
 * administrator and HR manager). One person's own yearly days are behind `leave.adjust` (HR officer
 * and HR manager), the permission for moving a balance by hand. Neither writes to the ledger: the
 * days are given by the accrual run, and carried at the year's close.
 */

export interface SetLeaveYearlyDays extends Command, YearlyDaysChange {
  readonly commandName: 'leave.set-yearly-days';
  readonly leavePolicyId: string;
  readonly expectedVersion: number;
}

export interface LeaveYearlyDaysSet {
  readonly leavePolicyId: string;
  readonly version: number;
}

const yearlyOf = (state: LeavePolicyState): Record<string, unknown> => ({
  accrualMethod: state.accrualMethod,
  accrualAmountMinutes: state.accrualAmountMinutes,
  prorationBasis: state.prorationBasis,
  serviceBands: state.serviceBands ?? null,
  carryOverMethod: state.carryOverMethod,
  carryOverCapMinutes: state.carryOverCapMinutes ?? null,
  carryOverExpiryMonths: state.carryOverExpiryMonths ?? null,
});

export const setLeaveYearlyDaysHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<SetLeaveYearlyDays, LeaveYearlyDaysSet> => ({
  commandName: 'leave.set-yearly-days',
  permission: LeavePermissions.policyManage,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const found = await dependencies.stores.policies.byId(transaction, command.leavePolicyId);

      if (found === undefined) return notFound<LeaveYearlyDaysSet>('leave policy');

      const revised = withYearlyDays(found, command);

      if (!revised.ok) return refusedBy<LeaveYearlyDaysSet>(revised.error);

      await dependencies.stores.policies.update(
        transaction,
        revised.value,
        command.expectedVersion,
      );
      transaction.collect([
        leaveEvent(
          LeaveEvents.policyYearlyDaysRevised,
          { aggregateType: 'leave_policy', aggregateId: found.id },
          { before: yearlyOf(found), after: yearlyOf(revised.value) },
          originOfCurrentRequest(),
          dependencies.clock.now(),
        ),
      ]);
      return success({ leavePolicyId: found.id, version: command.expectedVersion + 1 });
    }),
});

export interface SetLeavePersonalDays extends Command {
  readonly commandName: 'leave.set-personal-days';
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly minutesPerYear: number;
  readonly note: string;
}

export interface ClearLeavePersonalDays extends Command {
  readonly commandName: 'leave.clear-personal-days';
  readonly employmentId: string;
  readonly leaveTypeId: string;
}

export interface PersonalDaysChanged {
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly minutesPerYear?: number;
}

const changed = (
  dependencies: LeaveDependencies,
  row: { readonly employmentId: string; readonly leaveTypeId: string },
  change: { readonly before: number | null; readonly after: number | null; readonly note?: string },
) =>
  leaveEvent(
    LeaveEvents.personalDaysChanged,
    { aggregateType: 'employment', aggregateId: row.employmentId },
    { leaveTypeId: row.leaveTypeId, ...change },
    originOfCurrentRequest(),
    dependencies.clock.now(),
  );

export const setLeavePersonalDaysHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<SetLeavePersonalDays, PersonalDaysChanged> => ({
  commandName: 'leave.set-personal-days',
  permission: LeavePermissions.adjust,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const now = dependencies.clock.now();
      const type = await dependencies.stores.types.byId(transaction, command.leaveTypeId);
      const employment = await dependencies.employment.find(command.employmentId, isoOf(now));

      if (type === undefined) return notFound<PersonalDaysChanged>('leave type');
      if (employment === undefined) return notFound<PersonalDaysChanged>('employment');
      // Nobody sets their own yearly days (security review L-8): another HR person does.
      if ((await audienceOf(dependencies).ownEmployment()) === command.employmentId) {
        return refusedBy<PersonalDaysChanged>({
          reason: 'own_personal_days_refused',
          messageKey: 'leave.rejection.own_personal_days_refused',
        });
      }

      const set = setPersonalDays(
        { ...command, tenantId: currentTenant(), setBy: currentActor() },
        now,
      );

      if (!set.ok) return refusedBy<PersonalDaysChanged>(set.error);

      const existing = await dependencies.stores.personalDays.current(
        transaction,
        command.employmentId,
        command.leaveTypeId,
      );

      if (existing !== undefined) {
        await dependencies.stores.personalDays.close(transaction, existing.id, now);
      }
      await dependencies.stores.personalDays.insert(transaction, set.value);
      transaction.collect([
        changed(dependencies, command, {
          before: existing?.minutesPerYear ?? null,
          after: set.value.minutesPerYear,
          note: set.value.note,
        }),
      ]);
      return success({
        employmentId: command.employmentId,
        leaveTypeId: command.leaveTypeId,
        minutesPerYear: set.value.minutesPerYear,
      });
    }),
});

export const clearLeavePersonalDaysHandler = (
  dependencies: LeaveDependencies,
): CommandHandler<ClearLeavePersonalDays, PersonalDaysChanged> => ({
  commandName: 'leave.clear-personal-days',
  permission: LeavePermissions.adjust,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const existing = await dependencies.stores.personalDays.current(
        transaction,
        command.employmentId,
        command.leaveTypeId,
      );

      if (existing === undefined) return notFound<PersonalDaysChanged>('personal days');

      await dependencies.stores.personalDays.close(
        transaction,
        existing.id,
        dependencies.clock.now(),
      );
      transaction.collect([
        changed(dependencies, command, { before: existing.minutesPerYear, after: null }),
      ]);
      return success({ employmentId: command.employmentId, leaveTypeId: command.leaveTypeId });
    }),
});

export interface ListLeavePersonalDays extends Query {
  readonly queryName: 'leave.personal-days';
  readonly employmentId: string;
}

export interface PersonalDaysView {
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly minutesPerYear: number;
  readonly note: string;
  readonly setBy: string;
  readonly setAt: string;
}

const viewOf = (state: PersonalDaysState): PersonalDaysView => ({
  employmentId: state.employmentId,
  leaveTypeId: state.leaveTypeId,
  minutesPerYear: state.minutesPerYear,
  note: state.note,
  setBy: state.setBy,
  setAt: state.setAt.toISOString(),
});

/** Behind `leave.adjust`, like setting them: the notes say why, which is for the people deciding. */
export const listLeavePersonalDaysHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ListLeavePersonalDays, { readonly items: readonly PersonalDaysView[] }> => ({
  queryName: 'leave.personal-days',
  permission: LeavePermissions.adjust,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const rows = await dependencies.stores.personalDays.forEmployment(
        transaction,
        query.employmentId,
      );

      return success({ items: rows.map(viewOf) });
    }),
});
