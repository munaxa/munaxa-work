import { Card, EmptyState, StatCard } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { daysOf, hoursOf, named, type Language, type Translate } from '../shell/locale';
import type { LeaveBalanceView, LeaveTypeView } from './views';

/** The reader's balances, one card per leave type, in days of eight hours, as HR wrote the policy. */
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
  // Two leave years of one type (this year and next) read as the same card twice unless each says
  // which year it is.
  const yearOf = (balance: LeaveBalanceView): string =>
    balances.filter((other) => other.leaveTypeId === balance.leaveTypeId).length > 1
      ? ` · ${balance.leaveYearStart.slice(0, 4)}`
      : '';
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {balances.map((balance) => (
        <StatCard
          key={`${balance.leaveTypeId}-${balance.leaveYearStart}`}
          label={`${
            named(types.find((type) => type.leaveTypeId === balance.leaveTypeId)?.name, language) ??
            t('mine.type')
          }${yearOf(balance)}`}
          value={
            types.find((type) => type.leaveTypeId === balance.leaveTypeId)?.unit === 'hours'
              ? t('mine.available', { hours: hoursOf(balance.availableMinutes) })
              : t('mine.availableDays', { days: daysOf(balance.availableMinutes) })
          }
        />
      ))}
    </div>
  );
};
