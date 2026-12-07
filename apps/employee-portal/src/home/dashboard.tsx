import { Card, StatCard } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { clockTime, latestToday } from '../attendance/time';
import type { OwnAttendance } from '../attendance/views';
import { daysOf, hoursOf, named, type Language, type Translate } from '../shell/locale';
import { tabHref } from '../shell/portal-tabs';
import type { LeaveBalanceView, LeaveRequestView, LeaveTypeView } from '../leave/views';
import type { OwnPayslipSummary } from '../payroll/views';

/** The states the reader can still act on or is waiting for. */
export const WAITING = new Set(['draft', 'pending_approval']);

/** The balance the home page leads with: annual leave this year, else the first one. */
const leading = (
  balances: readonly LeaveBalanceView[],
  types: readonly LeaveTypeView[],
): { readonly balance: LeaveBalanceView; readonly type?: LeaveTypeView } | undefined => {
  const typeOf = (balance: LeaveBalanceView): LeaveTypeView | undefined =>
    types.find((type) => type.leaveTypeId === balance.leaveTypeId);
  const ordered = [...balances].sort((a, b) => a.leaveYearStart.localeCompare(b.leaveYearStart));
  const balance =
    ordered.find((candidate) => typeOf(candidate)?.code.toLowerCase().includes('annual')) ??
    ordered[0];

  return balance === undefined ? undefined : { balance, ...withType(typeOf(balance)) };
};

const withType = (type: LeaveTypeView | undefined): { readonly type?: LeaveTypeView } =>
  type === undefined ? {} : { type };

const todayText = (attendance: OwnAttendance | undefined, t: Translate, language: Language) => {
  if (attendance === undefined || !attendance.linked) return t('home.today.unknown');
  const last = latestToday(attendance.recentPunches, attendance.today);
  const at = clockTime(last?.occurredAt, attendance.zone, language);

  switch (last?.kind) {
    case 'clock_in':
    case 'break_end':
      return t('home.today.in', { time: at });
    case 'break_start':
      return t('home.today.break', { time: at });
    case 'clock_out':
      return t('home.today.out', { time: at });
    default:
      return t('home.today.none');
  }
};

/** The leave the reader has left, leading with annual leave. */
const LeaveTile = ({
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
  const value =
    lead === undefined
      ? '—'
      : lead.type?.unit === 'hours'
        ? t('mine.available', { hours: hoursOf(lead.balance.availableMinutes) })
        : t('mine.availableDays', { days: daysOf(lead.balance.availableMinutes) });

  return (
    <a href={tabHref('balances', language)} className="rounded-2xl">
      <StatCard
        label={named(lead?.type?.name, language) ?? t('home.leaveLeft')}
        value={value}
        hint={t('home.leaveLeftHint')}
      />
    </a>
  );
};

/** Four numbers the reader checks most: leave left, requests waiting, today, last pay. */
export const StatTiles = ({
  balances,
  types,
  requests,
  attendance,
  payslip,
  t,
  language,
}: {
  readonly balances: readonly LeaveBalanceView[];
  readonly types: readonly LeaveTypeView[];
  readonly requests: readonly LeaveRequestView[];
  readonly attendance: OwnAttendance | undefined;
  readonly payslip: OwnPayslipSummary | undefined;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const waiting = requests.filter((request) => WAITING.has(request.state)).length;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <LeaveTile balances={balances} types={types} t={t} language={language} />
      <a href={tabHref('requests', language)} className="rounded-2xl">
        <StatCard
          label={t('home.waiting')}
          value={String(waiting)}
          tone={waiting > 0 ? 'warning' : 'default'}
          hint={t('home.waitingHint')}
        />
      </a>
      <a href={tabHref('attendance', language)} className="rounded-2xl">
        <StatCard
          label={t('home.today.label')}
          value={todayText(attendance, t, language)}
          hint={t('home.today.hint')}
        />
      </a>
      <a href={tabHref('pay', language)} className="rounded-2xl">
        <StatCard
          label={t('home.lastPay')}
          value={payslip === undefined ? '—' : `${payslip.net.amount} ${payslip.currencyCode}`}
          hint={payslip === undefined ? t('home.noPay') : payslip.periodCode}
          tone="success"
        />
      </a>
    </div>
  );
};

/** The things an employee does most, large enough for a thumb on a phone. */
export const QuickActions = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const actions = [
    { key: 'request', href: tabHref('requests', language, '/new') },
    { key: 'overtime', href: `${tabHref('claims', language)}#overtime` },
    { key: 'reimbursement', href: `${tabHref('claims', language)}#reimbursement` },
    { key: 'clockIns', href: tabHref('attendance', language) },
  ];

  return (
    <Card className="p-4">
      <h2 className="mb-3 text-sm font-semibold text-primary">{t('portal.quick.label')}</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {actions.map((action) => (
          <li key={action.key}>
            <a
              href={action.href}
              className="flex min-h-14 items-center justify-center rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-center text-sm font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
            >
              {t(`portal.quick.${action.key}`)}
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
};
