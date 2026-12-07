import { Card, EmptyState, StatCard } from '@munaxa/ui';
import type { ReactNode } from 'react';

import type { ClaimView } from '../claims/views';
import { daysOf, hoursOf, named, type Language, type Translate } from '../shell/locale';
import type { LeaveBalanceView, LeaveTypeView } from './views';

/** What the year gave: opening, earned, carried in and adjusted, less what expired or moved on. */
const givenOf = (balance: LeaveBalanceView): number =>
  balance.openingMinutes +
  balance.accruedMinutes +
  balance.carriedInMinutes +
  balance.adjustedMinutes -
  balance.expiredMinutes -
  balance.carriedOutMinutes;

/**
 * The reader's balances, one card per leave type and year: what is left in large type, what the
 * year gave and what was taken, and a bar between them. In days of eight hours, as HR wrote the
 * policy, or in hours for a type counted in hours.
 */
export const Balances = ({
  balances,
  types,
  t,
  language,
}: {
  readonly balances: readonly LeaveBalanceView[];
  readonly types: readonly LeaveTypeView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  if (balances.length === 0) {
    return (
      <Card className="p-4">
        <EmptyState title={t('mine.noBalances')} />
      </Card>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {balances.map((balance) => (
        <li key={`${balance.leaveTypeId}-${balance.leaveYearStart}`}>
          <BalanceCard
            balance={balance}
            type={types.find((candidate) => candidate.leaveTypeId === balance.leaveTypeId)}
            t={t}
            language={language}
          />
        </li>
      ))}
    </ul>
  );
};

const BalanceCard = ({
  balance,
  type,
  t,
  language,
}: {
  readonly balance: LeaveBalanceView;
  readonly type: LeaveTypeView | undefined;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const amount = (minutes: number): string =>
    type?.unit === 'hours'
      ? t('balances.hours', { hours: hoursOf(minutes) })
      : t('balances.days', { days: daysOf(minutes) });
  const given = givenOf(balance);
  const share =
    given > 0 ? Math.min(100, Math.max(0, (balance.availableMinutes / given) * 100)) : 0;

  return (
    <Card className="flex h-full flex-col gap-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">{named(type?.name, language) ?? t('mine.type')}</p>
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
          {balance.leaveYearStart.slice(0, 4)}
        </span>
      </div>
      <p className="text-2xl font-bold text-primary">{amount(balance.availableMinutes)}</p>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={t('balances.leftOf', {
          left: amount(balance.availableMinutes),
          given: amount(given),
        })}
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">
        {t('balances.givenTaken', { given: amount(given), taken: amount(balance.consumedMinutes) })}
      </p>
      {balance.notYetEarnedMinutes === undefined ? null : (
        <p className="text-xs text-muted-foreground">
          {t('balances.toEarn', { days: amount(balance.notYetEarnedMinutes) })}
        </p>
      )}
    </Card>
  );
};

/** Overtime this year (owner ask 7 Dec 2026, "extra hours"): approved, and still waiting. */
export const ExtraHours = ({
  claims,
  year,
  t,
}: {
  readonly claims: readonly ClaimView[];
  readonly year: string;
  readonly t: Translate;
}): ReactNode => {
  const overtime = claims.filter(
    (claim) => claim.kind === 'overtime' && claim.workDate.startsWith(year),
  );
  const minutesIn = (state: string): number =>
    overtime
      .filter((claim) => claim.state === state)
      .reduce((sum, claim) => sum + (claim.minutes ?? 0), 0);

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <StatCard
        label={t('balances.overtimeApproved', { year })}
        value={t('balances.hours', { hours: hoursOf(minutesIn('approved')) })}
        tone="success"
      />
      <StatCard
        label={t('balances.overtimeWaiting')}
        value={t('balances.hours', { hours: hoursOf(minutesIn('pending_approval')) })}
        tone="warning"
      />
    </div>
  );
};
