import type { ReactNode } from 'react';
import { Card, CountUp } from '@munaxa/ui';
import type { PayrollDashboardView } from '@work/payroll/contracts';

import { navIcon } from '../shell/nav-icons';
import type { Translate } from '../shell/locale';
import { CardHeading } from './today';

/**
 * Payroll at a glance: what is waiting to be approved, as the reference's payroll card leads with
 * its pay run, then what is open and what is wrong. Read from Payroll's own dashboard.
 */
export const PayrollCard = ({
  t,
  language,
  payroll,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly payroll: PayrollDashboardView | undefined;
}): ReactNode => {
  if (payroll === undefined) return null;
  const rows: readonly {
    readonly key: string;
    readonly value: number;
    readonly alert?: boolean;
  }[] = [
    { key: 'openPeriods', value: payroll.openPeriods },
    { key: 'problems', value: payroll.unresolvedExceptions, alert: true },
    { key: 'stale', value: payroll.staleRuns, alert: true },
    { key: 'finalized', value: payroll.finalizedThisMonth },
  ];
  return (
    <Card className="work-panel flex flex-col gap-4 rounded-2xl p-5">
      <CardHeading title={t('admin.home.payroll.title')} icon="layers" />
      <div className="flex items-end gap-3">
        <span className="font-display text-5xl font-semibold leading-none tabular-nums text-primary">
          <CountUp value={payroll.runsAwaitingApproval} durationMs={900} />
        </span>
        <span className="pb-1 text-sm text-muted-foreground">
          {t('admin.home.payroll.awaiting')}
        </span>
      </div>
      <ul className="work-stagger flex flex-col">
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex items-center justify-between gap-3 border-t border-border py-2.5 text-sm first:border-t-0"
          >
            <span className="flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${row.alert === true && row.value > 0 ? 'bg-destructive' : 'bg-primary/40'}`}
              />
              {t(`admin.home.payroll.${row.key}`)}
            </span>
            <span className="font-semibold tabular-nums">{row.value}</span>
          </li>
        ))}
      </ul>
      <a
        href={`/payroll?lang=${language}`}
        className="group mt-auto inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
      >
        {t('admin.home.payroll.open')}
        <span className="transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5 [&_svg]:size-4">
          {navIcon('arrow')}
        </span>
      </a>
    </Card>
  );
};
