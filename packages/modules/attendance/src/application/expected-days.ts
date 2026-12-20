import { success, type Command, type CommandHandler, type Transaction } from '@work/kernel';

import { AttendanceDay } from '../domain/attendance-day.js';
import type { AttendanceDayState } from '../domain/attendance-day-state.js';
import {
  addDays,
  daysBetween,
  isCivilDate,
  isExpectedToWork,
} from '../domain/attendance-vocabulary.js';
import { civilDateAt } from '../domain/zoned-time.js';

import { conflicted, currentTenant } from './attendance-context.js';
import { AttendancePermissions } from './attendance-permissions.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import { DEFAULT_ZONE, resolveExpectation, tenantZone } from './expectation-resolution.js';
import { recalculateOne } from './recalculate.use-case.js';

/**
 * Days nobody punched on (audit C-3, 9 Dec 2026).
 *
 * A day used to come into existence only when a punch arrived. Somebody scheduled to work who never
 * came had **no day at all**: no absence, no exception, nothing for payroll to deduct, and the
 * dashboard's "absent" count could not see them. This opens the day for every date on which
 * something was expected of the person — a scheduled shift, or a roster entry that asks for work —
 * inside the employment, so the ordinary calculation finds the absence and says so.
 *
 * It runs from three places: the hourly housekeeping (yesterday and the day before, for every active
 * employment), a period freeze (every date of the period, before anything is frozen), and the
 * command below, for an operator who wants a range redone.
 */

/** The longest range one call opens, so a run finishes. */
export const MAX_OPEN_RANGE_DAYS = 62;

/** Opens the missing expected days of one employment in a range. Answers the days it opened. */
export const openExpectedDays = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  request: { readonly employmentId: string; readonly from: string; readonly to: string },
): Promise<readonly AttendanceDayState[]> => {
  const existing = await dependencies.stores.days.forPeriod(
    transaction,
    request.employmentId,
    request.from,
    request.to,
  );
  const present = new Set(existing.map((day) => day.attendanceDate));
  const opened: AttendanceDayState[] = [];
  const now = dependencies.clock.now();
  const span = Math.min(daysBetween(request.from, request.to), MAX_OPEN_RANGE_DAYS - 1);

  for (let offset = 0; offset <= span; offset += 1) {
    const onDate = addDays(request.from, offset);

    if (present.has(onDate)) continue;

    const resolved = await resolveExpectation(transaction, dependencies, {
      employmentId: request.employmentId,
      attendanceDate: onDate,
    });

    if (resolved === undefined || !expectedOn(resolved, onDate)) continue;

    const day = AttendanceDay.open(
      {
        tenantId: currentTenant(),
        employmentId: request.employmentId,
        attendanceDate: onDate,
        zone: resolved.zone,
      },
      now,
    );

    await dependencies.stores.days.insert(transaction, day.snapshot());
    opened.push(day.snapshot());
  }
  if (opened.length === 0) return opened;

  // As stored, so a recalculation that follows writes against the version the store holds.
  const ids = new Set(opened.map((day) => day.id));
  const stored = await dependencies.stores.days.forPeriod(
    transaction,
    request.employmentId,
    request.from,
    request.to,
  );

  return stored.filter((day) => ids.has(day.id));
};

export const expectedOn = (
  resolved: NonNullable<Awaited<ReturnType<typeof resolveExpectation>>>,
  onDate: string,
): boolean => {
  const employment = resolved.employment;

  if (employment !== undefined) {
    if (onDate < employment.startDate) return false;
    if (employment.endDate !== undefined && onDate > employment.endDate) return false;
  }

  const entry = resolved.expectation.rosterEntry;

  if (entry !== undefined) return isExpectedToWork(entry.kind);
  return resolved.expectation.dayKind === 'working' && resolved.expectation.shift !== undefined;
};

export interface OpenExpectedDaysCommand extends Command {
  readonly commandName: 'attendance.open-expected-days';
  readonly from: string;
  readonly to: string;
  /** One employment, or every active one up to the limit. */
  readonly employmentId?: string;
  readonly limit?: number;
}

export interface ExpectedDaysOpened {
  readonly employments: number;
  readonly opened: number;
  readonly calculated: number;
}

export const openExpectedDaysHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<OpenExpectedDaysCommand, ExpectedDaysOpened> => ({
  commandName: 'attendance.open-expected-days',
  permission: AttendancePermissions.recalculate,

  handle: async (command) => {
    if (!isCivilDate(command.from) || !isCivilDate(command.to)) {
      return conflicted<ExpectedDaysOpened>('period_malformed');
    }
    if (command.to < command.from) {
      return conflicted<ExpectedDaysOpened>('period_ends_before_it_begins');
    }
    return success(
      await openAndCalculate(dependencies, {
        from: command.from,
        to: command.to,
        ...(command.employmentId === undefined ? {} : { employmentId: command.employmentId }),
        limit: command.limit ?? 200,
      }),
    );
  },
});

/** Opens the expected days for one employment or the active ones, and calculates what it opened. */
const openAndCalculate = async (
  dependencies: AttendanceDependencies,
  request: {
    readonly from: string;
    readonly to: string;
    readonly employmentId?: string;
    readonly limit: number;
  },
): Promise<ExpectedDaysOpened> => {
  const employments =
    request.employmentId === undefined
      ? (await dependencies.employment.activeEmployments(Math.min(1000, request.limit))).map(
          (employment) => employment.employmentId,
        )
      : [request.employmentId];
  let opened = 0;
  let calculated = 0;

  for (const employmentId of employments) {
    // One transaction per employment, so one person's failure is not everybody's.
    try {
      const done = await dependencies.unitOfWork.execute(async (transaction) => {
        const days = await openExpectedDays(transaction, dependencies, {
          employmentId,
          from: request.from,
          to: request.to,
        });
        let ok = 0;

        for (const day of days) {
          if ((await recalculateOne(transaction, dependencies, day)).ok) ok += 1;
        }
        return { opened: days.length, calculated: ok };
      });

      opened += done.opened;
      calculated += done.calculated;
    } catch {
      // The next run tries again; nothing here is lost by waiting an hour.
    }
  }
  return { employments: employments.length, opened, calculated };
};

/**
 * How far back the housekeeping opens missing days (owner test 20 Dec 2026). It used to look at the
 * last two dates only, so the days Testing was switched off never got their no-shows. Two weeks
 * also matches the missed-punch lookback; a day that already exists is skipped at once.
 */
export const HOUSEKEEPING_LOOKBACK_DAYS = 14;

/**
 * The hourly housekeeping, for one company, as its machine (audit M: nothing recalculated days on
 * a timer, so a day stayed stale until somebody pressed a button). Opens the expected days of the
 * last two weeks, then recalculates what is stale. Bounded, so a run finishes; the next hour carries
 * on where it stopped.
 */
export const attendanceHousekeeping = async (
  dependencies: AttendanceDependencies,
  options: { readonly employments?: number; readonly staleDays?: number } = {},
): Promise<ExpectedDaysOpened & { readonly recalculated: number }> => {
  const now = dependencies.clock.now();
  const today = civilDateAt(now, await tenantZone(dependencies, civilDateAt(now, DEFAULT_ZONE)));
  const opened = await openAndCalculate(dependencies, {
    from: addDays(today, -HOUSEKEEPING_LOOKBACK_DAYS),
    to: addDays(today, -1),
    limit: options.employments ?? 500,
  });
  const recalculated = await dependencies.unitOfWork.execute(async (transaction) => {
    const stale = await dependencies.stores.days.stale(transaction, options.staleDays ?? 500);
    let count = 0;

    for (const day of stale) {
      if ((await recalculateOne(transaction, dependencies, day)).ok) count += 1;
    }
    return count;
  });

  return { ...opened, recalculated };
};
