import { clockTime } from '../attendance/time';
import type { TodayActivity } from '../attendance/today';
import type { LeaveBalanceView, LeaveTypeView } from '../leave/views';
import { daysOf, hoursOf, type Language, type Translate } from '../shell/locale';
import type { Status } from '../shell/page-parts';

/**
 * The figures the home page and the other pages share (redesign, 10 Dec 2026): what a leave year
 * gave, the balance the home page leads with, a balance in its unit, a request's status colour and
 * today's line.
 */

/** The states the reader can still act on or is waiting for. */
export const WAITING = new Set(['draft', 'pending_approval']);

/** What the year gave: opening, earned, carried in and adjusted, less what expired or moved on. */
export const givenOf = (balance: LeaveBalanceView): number =>
  balance.openingMinutes +
  balance.accruedMinutes +
  balance.carriedInMinutes +
  balance.adjustedMinutes -
  balance.expiredMinutes -
  balance.carriedOutMinutes;

const typeOf = (
  balance: LeaveBalanceView,
  types: readonly LeaveTypeView[],
): LeaveTypeView | undefined => types.find((type) => type.leaveTypeId === balance.leaveTypeId);

/** The balance the home page leads with: annual leave of the latest year, else the first one. */
export const leading = (
  balances: readonly LeaveBalanceView[],
  types: readonly LeaveTypeView[],
): { readonly balance: LeaveBalanceView; readonly type?: LeaveTypeView } | undefined => {
  const ordered = [...balances].sort((a, b) => b.leaveYearStart.localeCompare(a.leaveYearStart));
  const balance =
    ordered.find((candidate) => typeOf(candidate, types)?.code.toLowerCase().includes('annual')) ??
    ordered[0];
  const type = balance === undefined ? undefined : typeOf(balance, types);

  return balance === undefined ? undefined : { balance, ...(type === undefined ? {} : { type }) };
};

/** A balance in the unit its type counts in. */
export const amountIn = (
  type: LeaveTypeView | undefined,
  minutes: number,
  t: Translate,
): string => {
  if (type?.unit === 'hours') return t('balances.hours', { hours: hoursOf(minutes) });
  const days = daysOf(minutes);

  return days === '1' ? t('ui.oneDay') : t('balances.days', { days });
};

/** Today's line for the tile and the card: in since, on a break, out, or not in yet. */
export const todayLine = (
  activity: TodayActivity,
  zone: string,
  t: Translate,
  language: Language,
): string => {
  switch (activity.state) {
    case 'in':
      return t('home.today.in', { time: clockTime(activity.firstIn?.occurredAt, zone, language) });
    case 'break':
      return t('home.today.break', {
        time: clockTime(activity.breakStart?.occurredAt, zone, language),
      });
    case 'out':
      return t('home.today.out', { time: clockTime(activity.lastOut?.occurredAt, zone, language) });
    default:
      return t('home.today.none');
  }
};

const STATUS_OF: Readonly<Record<string, Status>> = {
  approved: 'success',
  pending_approval: 'warning',
  draft: 'warning',
  rejected: 'danger',
};

export const statusOf = (state: string): Status => STATUS_OF[state] ?? 'muted';

export interface MyAnnouncement {
  readonly announcementId: string;
  readonly title: { readonly en?: string; readonly ar?: string };
  readonly body: { readonly en?: string; readonly ar?: string };
  readonly sentAt: string;
  readonly read: boolean;
}

/** A date written out, with Latin digits in both languages ("9 Dec 2026"). */
export const shortDate = (iso: string, language: Language): string =>
  new Intl.DateTimeFormat(`${language}-u-nu-latn`, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
