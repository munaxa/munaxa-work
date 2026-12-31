import type { Transaction } from '@work/kernel';

import { addDays } from '../domain/attendance-vocabulary.js';
import { civilDateAt } from '../domain/zoned-time.js';

import { currentTenant } from './attendance-context.js';
import { withBatchReads } from './batch-reads.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import { DEFAULT_ZONE, resolveExpectation } from './expectation-resolution.js';
import { expectedOn } from './expected-days.js';

/** The most employments the planned count reads, so one screen stays quick. */
export const PLANNED_LIMIT = 1000;

/**
 * Who the plan expects on a day, kept for a minute per company and day (security review 20 Dec,
 * L-3): the overview asks for the same day several times while HR moves around, and each answer
 * reads every active person's plan. A day's plan rarely changes within a minute; the attendance
 * days themselves are always read fresh, so somebody who clocks in drops off the list at once.
 */
const PLANNED_CACHE_MS = 60_000;
const PLANNED_CACHE_SIZE = 200;
const plannedCache = new Map<string, { readonly at: number; readonly ids: readonly string[] }>();

/** The days the overview shows: the last month and the week ahead. Others are not counted. */
const PLANNED_BACK_DAYS = 31;
const PLANNED_AHEAD_DAYS = 7;

const plannedOn = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  onDate: string,
): Promise<readonly string[]> => {
  const key = `${currentTenant()}|${onDate}`;
  const now = dependencies.clock.now().getTime();
  const kept = plannedCache.get(key);
  if (kept !== undefined && now - kept.at < PLANNED_CACHE_MS) return kept.ids;
  const employments = await dependencies.employment.activeEmployments(PLANNED_LIMIT);
  const batch = withBatchReads(dependencies);
  const ids: string[] = [];
  for (const employment of employments) {
    const resolved = await resolveExpectation(transaction, batch, {
      employmentId: employment.employmentId,
      attendanceDate: onDate,
    });
    if (resolved !== undefined && expectedOn(resolved, onDate)) ids.push(employment.employmentId);
  }
  if (plannedCache.size >= PLANNED_CACHE_SIZE) plannedCache.clear();
  plannedCache.set(key, { at: now, ids });
  return ids;
};

export const plannedWithoutDay = async (
  transaction: Transaction,
  dependencies: AttendanceDependencies,
  onDate: string,
  withDay: ReadonlySet<string>,
): Promise<string[]> => {
  const today = civilDateAt(dependencies.clock.now(), DEFAULT_ZONE);
  if (onDate < addDays(today, -PLANNED_BACK_DAYS) || onDate > addDays(today, PLANNED_AHEAD_DAYS)) {
    return [];
  }
  const planned = await plannedOn(transaction, dependencies, onDate);
  return planned.filter((id) => !withDay.has(id));
};
