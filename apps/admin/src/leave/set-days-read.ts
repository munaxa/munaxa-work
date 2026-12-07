import type { LeaveBalanceView } from '@work/leave/contracts';

import { apiRead } from '../shell/api-request';

export const DAY_MINUTES = 480;

/** Days left in the leave year containing `onDate`: usable today plus what is still to be earned. */
export const daysLeftIn = async (
  employmentId: string,
  leaveTypeId: string,
  onDate: string,
): Promise<number | undefined> => {
  const query = new URLSearchParams({ employmentId, leaveTypeId, size: '20' });
  const page = await apiRead<{ readonly items?: readonly LeaveBalanceView[] }>(
    `/leave/balances?${query.toString()}`,
  );
  if (page === undefined) return undefined;
  const year = (page.items ?? []).find(
    (balance) =>
      balance.employmentId === employmentId &&
      balance.leaveTypeId === leaveTypeId &&
      balance.leaveYearStart <= onDate &&
      onDate <= balance.leaveYearEnd,
  );
  return year === undefined ? 0 : year.availableMinutes + (year.notYetEarnedMinutes ?? 0);
};
