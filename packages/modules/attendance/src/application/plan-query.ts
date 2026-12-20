import { success, type Query, type QueryHandler, type Transaction } from '@work/kernel';

import type { PlannedDayView, PlanView } from '../contracts/views.js';
import { assignmentOn, type ScheduleDayState, type ScheduleState } from '../domain/schedule.js';
import { addDays, daysBetween, isCivilDate } from '../domain/attendance-vocabulary.js';

import { conflicted } from './attendance-context.js';
import { AttendancePermissions } from './attendance-permissions.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';

/**
 * Who is planned on which shift, day by day (owner test 20 Dec 2026: "do we have a report for
 * shift employees or rotas employees?"). The Shift roster report lays it out as the month grid HR
 * keeps in Excel.
 *
 * The same rule the calculation uses, read in bulk: a rota day (roster entry) wins outright; else
 * the rota the person is assigned to that day gives its shift, or a rest day when that day of the
 * cycle has none; else the day is unscheduled. Holidays from the company calendar are not looked up
 * here: a holiday shows as the shift it replaces.
 *
 * Bounded: one month at most, and only employments Employment lists as active. Held to the export
 * permission, like the other attendance reports.
 */

export const PLAN_MAX_DAYS = 31;
const PLAN_EMPLOYMENTS = 1000;

export interface ReadPlan extends Query {
  readonly queryName: 'attendance.read-plan';
  readonly from: string;
  readonly to: string;
}

interface Rota {
  readonly schedule: ScheduleState;
  readonly days: readonly ScheduleDayState[];
}

const positionOn = (anchor: string, length: number, onDate: string): number => {
  const elapsed = daysBetween(anchor, onDate);
  return ((elapsed % length) + length) % length;
};

type RotaReader = (scheduleId: string) => Promise<Rota | undefined>;
type Assignments = Parameters<typeof assignmentOn>[0];
type RosterEntry = Awaited<
  ReturnType<AttendanceDependencies['stores']['rosters']['between']>
>[number];
type Employment = Awaited<
  ReturnType<AttendanceDependencies['employment']['activeEmployments']>
>[number];

const employedOn = (employment: Employment, onDate: string): boolean =>
  onDate >= employment.startDate &&
  (employment.endDate === undefined || onDate <= employment.endDate);

/** One day of one person: the rota day if there is one, else the assigned rota's cycle. */
const dayOf = async (
  onDate: string,
  entry: RosterEntry | undefined,
  assignments: Assignments,
  rotaOf: RotaReader,
): Promise<PlannedDayView> => {
  if (entry !== undefined) {
    return {
      date: onDate,
      kind: entry.kind,
      ...(entry.shiftId === undefined ? {} : { shiftId: entry.shiftId }),
    };
  }
  const assignment = assignmentOn(assignments, onDate);
  const rota = assignment === undefined ? undefined : await rotaOf(assignment.scheduleId);
  if (rota === undefined) return { date: onDate, kind: 'unscheduled' };
  const position = positionOn(rota.schedule.cycleAnchorDate, rota.schedule.cycleLengthDays, onDate);
  const placed = rota.days.find((day) => day.cyclePosition === position);
  return placed === undefined
    ? { date: onDate, kind: 'rest' }
    : { date: onDate, kind: 'shift', shiftId: placed.shiftId };
};

const rotaReader = (dependencies: AttendanceDependencies, transaction: Transaction): RotaReader => {
  const rotas = new Map<string, Rota | undefined>();
  return async (scheduleId) => {
    if (!rotas.has(scheduleId)) {
      const schedule = await dependencies.stores.schedules.byId(transaction, scheduleId);
      rotas.set(
        scheduleId,
        schedule === undefined
          ? undefined
          : {
              schedule,
              days: await dependencies.stores.scheduleDays.forSchedule(transaction, schedule.id),
            },
      );
    }
    return rotas.get(scheduleId);
  };
};

const periodProblem = (query: ReadPlan): string | undefined => {
  if (!isCivilDate(query.from) || !isCivilDate(query.to)) return 'period_malformed';
  if (query.to < query.from) return 'period_ends_before_it_begins';
  if (daysBetween(query.from, query.to) >= PLAN_MAX_DAYS) return 'period_too_long';
  return undefined;
};

export const readPlanHandler = (
  dependencies: AttendanceDependencies,
): QueryHandler<ReadPlan, PlanView> => ({
  queryName: 'attendance.read-plan',
  permission: AttendancePermissions.export,

  handle: async (query) => {
    const problem = periodProblem(query);
    if (problem !== undefined) return conflicted<PlanView>(problem);
    const employments = await dependencies.employment.activeEmployments(PLAN_EMPLOYMENTS);
    return dependencies.unitOfWork.execute(async (transaction) => {
      const rotaOf = rotaReader(dependencies, transaction);
      const entries = await dependencies.stores.rosters.between(transaction, query.from, query.to);
      const byDay = new Map(
        entries.map((entry) => [`${entry.employmentId}|${entry.onDate}`, entry] as const),
      );
      const span = daysBetween(query.from, query.to);
      const people = [];
      for (const employment of employments) {
        const assignments = await dependencies.stores.assignments.forEmployment(
          transaction,
          employment.employmentId,
        );
        const days: PlannedDayView[] = [];
        for (let offset = 0; offset <= span; offset += 1) {
          const onDate = addDays(query.from, offset);
          if (!employedOn(employment, onDate)) continue;
          const entry = byDay.get(`${employment.employmentId}|${onDate}`);
          days.push(await dayOf(onDate, entry, assignments, rotaOf));
        }
        people.push({ employmentId: employment.employmentId, days });
      }
      return success({ from: query.from, to: query.to, people });
    });
  },
});
