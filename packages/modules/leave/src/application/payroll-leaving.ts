import type { Transaction } from '@work/kernel';

import { WORKING_DAY_MINUTES } from '../domain/leave-vocabulary.js';
import { notYetEarned } from '../domain/yearly-days.js';
import type { LeaveOnLeavingView } from '../contracts/views.js';
import type { LeaveDependencies } from './leave-dependencies.js';
import { resolvePolicy } from './policy-resolution.js';

/**
 * The annual leave a person has not taken when their job ends, which the employer pays
 * (Labour Law No. 8 of 1996, Article 63; owner, 8 Dec 2026).
 *
 * Which leave counts: a type whose rule gives yearly days by years of service (the annual leave of
 * Article 61, as the HR manager set it up) or whose rule HR marked as payable in cash. Sick leave and
 * other types are never paid out. What counts is what could be taken on the last day: the balance
 * of each leave year that contains the end date, less the part of the year's days not earned yet
 * on that day (earned a twelfth a month, owner rule of 7 Dec 2026). Leave states the minutes and
 * days; it never prices them.
 */

export interface Leaver {
  readonly employmentId: string;
  readonly endDate: string;
}

const MAX_BALANCES = 200;

export const unusedOnLeaving = async (
  dependencies: LeaveDependencies,
  transaction: Transaction,
  leavers: readonly Leaver[],
): Promise<ReadonlyMap<string, LeaveOnLeavingView>> => {
  const out = new Map<string, LeaveOnLeavingView>();
  for (const leaver of leavers) {
    const minutes = await unusedFor(dependencies, transaction, leaver);
    out.set(leaver.employmentId, {
      endDate: leaver.endDate,
      minutes,
      days: Math.round((minutes / WORKING_DAY_MINUTES) * 100) / 100,
    });
  }
  return out;
};

const unusedFor = async (
  dependencies: LeaveDependencies,
  transaction: Transaction,
  leaver: Leaver,
): Promise<number> => {
  const employment = await dependencies.employment.find(leaver.employmentId, leaver.endDate);
  if (employment === undefined) return 0;
  const page = await dependencies.stores.balances.search(transaction, {
    employmentId: leaver.employmentId,
    limit: MAX_BALANCES,
    offset: 0,
  });
  let total = 0;
  for (const balance of page.items) {
    const open =
      balance.closedAt === undefined &&
      balance.leaveYearStart <= leaver.endDate &&
      balance.leaveYearEnd >= leaver.endDate;
    if (!open) continue;
    const resolved = await resolvePolicy(transaction, dependencies, {
      employment,
      leaveTypeId: balance.leaveTypeId,
      onDate: leaver.endDate,
    });
    if (!resolved.ok) continue;
    const policy = resolved.value.policy;
    if (policy.accrualMethod !== 'service_band' && !policy.encashable) continue;
    const pending = notYetEarned(policy, balance, employment.startDate, leaver.endDate);
    total += Math.max(0, balance.availableMinutes - pending);
  }
  return total;
};
