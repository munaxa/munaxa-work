import { Card, EmptyState, StatCard } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { hoursOf, named, type Language, type Translate } from '../shell/locale';
import type { LeaveBalanceView, LeaveTypeView } from './views';

/** The reader's balances, one card per leave type, in hours: exact, with no day length assumed. */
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
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {balances.map((balance) => (
        <StatCard
          key={`${balance.leaveTypeId}-${balance.leaveYearStart}`}
          label={
            named(types.find((type) => type.leaveTypeId === balance.leaveTypeId)?.name, language) ??
            t('mine.type')
          }
          value={t('mine.available', { hours: hoursOf(balance.availableMinutes) })}
        />
      ))}
    </div>
  );
};
