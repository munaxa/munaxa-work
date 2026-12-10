import type { ReactNode } from 'react';

import { duration } from '../attendance/time';
import { todayActivity } from '../attendance/today';
import type { OwnAttendance } from '../attendance/views';
import type { ClaimView } from '../claims/views';
import type { LeaveBalanceView, LeaveRequestView, LeaveTypeView } from '../leave/views';
import { moneyText } from '../payroll/money';
import type { OwnPayslipSummary } from '../payroll/views';
import { named, type Language, type Translate } from '../shell/locale';
import { Tile } from '../shell/page-parts';
import { tabHref } from '../shell/portal-tabs';
import { WAITING, amountIn, leading, todayLine } from './figures';

/** Today in one tile: in since, on a break, out, or not in yet, and the time worked so far. */
const TodayTile = ({
  attendance,
  nowMs,
  t,
  language,
}: {
  readonly attendance: OwnAttendance | undefined;
  readonly nowMs: number;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const activity =
    attendance?.linked === true
      ? todayActivity(attendance.recentPunches, attendance.today, nowMs)
      : undefined;

  return (
    <Tile
      icon="clock"
      tone="green"
      label={t('home.today.label')}
      value={
        activity === undefined || attendance === undefined
          ? t('home.today.unknown')
          : todayLine(activity, attendance.zone, t, language)
      }
      hint={
        activity === undefined || activity.state === 'none'
          ? t('home.today.hint')
          : t('ui.home.working', { time: duration(activity.workedMinutes) })
      }
      href={tabHref('attendance', language)}
    />
  );
};

/** Four numbers the reader checks most: leave left, requests waiting, today, last pay. */
export const StatTiles = ({
  balances,
  types,
  requests,
  claims,
  attendance,
  payslip,
  nowMs,
  t,
  language,
}: {
  readonly balances: readonly LeaveBalanceView[];
  readonly types: readonly LeaveTypeView[];
  readonly requests: readonly LeaveRequestView[];
  readonly claims: readonly ClaimView[];
  readonly attendance: OwnAttendance | undefined;
  readonly payslip: OwnPayslipSummary | undefined;
  readonly nowMs: number;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const waiting =
    requests.filter((request) => WAITING.has(request.state)).length +
    claims.filter((claim) => claim.state === 'pending_approval').length;
  const lead = leading(balances, types);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Tile
        icon="calendar"
        tone="rose"
        label={named(lead?.type?.name, language) ?? t('home.leaveLeft')}
        value={lead === undefined ? '—' : amountIn(lead.type, lead.balance.availableMinutes, t)}
        hint={t('ui.home.available')}
        href={tabHref('balances', language)}
      />
      <Tile
        icon="hourglass"
        tone="amber"
        label={t('home.waiting')}
        value={String(waiting)}
        hint={t('home.waitingHint')}
        href={`${tabHref('requests', language)}&status=pending`}
      />
      <TodayTile attendance={attendance} nowMs={nowMs} t={t} language={language} />
      <Tile
        icon="coins"
        tone="lavender"
        label={t('home.lastPay')}
        value={payslip === undefined ? '—' : moneyText(payslip.net.amount, payslip.currencyCode)}
        hint={payslip === undefined ? t('home.noPay') : payslip.periodCode}
        href={tabHref('pay', language)}
      />
    </div>
  );
};
