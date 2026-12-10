import type { ReactNode } from 'react';

import type { LeaveBalanceView, LeaveTypeView } from '../leave/views';
import { daysOf, hoursOf, named, type Language, type Translate } from '../shell/locale';
import { Empty, Panel } from '../shell/page-parts';
import { tabHref } from '../shell/portal-tabs';
import { amountIn, givenOf, leading } from './figures';

const CIRCUMFERENCE = 2 * Math.PI * 40;

/** The ring itself: the share left of what the year gave, and the amount left in its middle. */
const Ring = ({
  share,
  amount,
  caption,
}: {
  readonly share: number;
  readonly amount: string;
  readonly caption: string;
}): ReactNode => (
  <div className="relative size-40 shrink-0">
    <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
      <circle cx="50" cy="50" r="40" fill="none" strokeWidth="14" className="stroke-primary/25" />
      <circle
        cx="50"
        cy="50"
        r="40"
        fill="none"
        strokeWidth="14"
        strokeLinecap="butt"
        className="stroke-primary"
        strokeDasharray={`${share * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
      />
    </svg>
    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
      <span className="text-3xl font-bold">{amount}</span>
      <span className="text-xs text-muted-foreground">{caption}</span>
    </div>
  </div>
);

/** The leading balance as a ring: what is left, what was taken, what the year gave. */
export const LeaveRing = ({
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
  const lead = leading(balances, types);
  const more = { href: tabHref('balances', language), label: t('ui.viewDetails') };

  if (lead === undefined) {
    return (
      <Panel icon="calendar" title={t('ui.home.leaveBalance')} more={more}>
        <Empty>{t('mine.noBalances')}</Empty>
      </Panel>
    );
  }
  const hours = lead.type?.unit === 'hours';
  const given = Math.max(0, givenOf(lead.balance));
  const left = Math.max(0, lead.balance.availableMinutes);
  const used = Math.max(0, lead.balance.consumedMinutes);
  const rows: readonly (readonly [string, string, string])[] = [
    ['bg-primary', t('ui.home.availableLabel'), amountIn(lead.type, left, t)],
    ['bg-primary/35', t('ui.home.used'), amountIn(lead.type, used, t)],
    [
      'bg-primary/10 border border-primary/20',
      t('ui.home.entitlement'),
      amountIn(lead.type, given, t),
    ],
  ];

  return (
    <Panel
      icon="calendar"
      title={named(lead.type?.name, language) ?? t('ui.home.leaveBalance')}
      more={more}
    >
      <div className="flex flex-wrap items-center gap-6">
        <Ring
          share={given > 0 ? Math.min(1, left / given) : 0}
          amount={hours ? hoursOf(left) : daysOf(left)}
          caption={hours ? t('ui.home.hoursLeft') : t('ui.home.daysLeft')}
        />
        <dl className="flex min-w-40 flex-1 flex-col gap-3 text-sm">
          {rows.map(([swatch, term, value]) => (
            <div key={term} className="flex items-center gap-2">
              <span aria-hidden="true" className={`size-3 rounded ${swatch}`} />
              <dt className="flex-1">{term}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Panel>
  );
};
