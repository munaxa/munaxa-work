import type { ReactNode } from 'react';

import type { ClaimView } from '../claims/views';
import { amountIn, givenOf } from '../home/figures';
import { Icon } from '../shell/icons';
import { hoursOf, named, type Language, type Translate } from '../shell/locale';
import { Empty, Panel, Tile, type TileTone } from '../shell/page-parts';
import { tabHref } from '../shell/portal-tabs';
import type { LeaveBalanceView, LeaveTypeView } from './views';

/** The leave years the reader has balances in, newest first. */
export const yearsOf = (balances: readonly LeaveBalanceView[]): readonly string[] =>
  [...new Set(balances.map((balance) => balance.leaveYearStart.slice(0, 4)))].sort().reverse();

/** Of what the year gave, the share taken, as a whole percentage between 0 and 100. */
export const usedShare = (balance: LeaveBalanceView): number => {
  const given = givenOf(balance);

  return given > 0
    ? Math.round(Math.min(100, Math.max(0, (balance.consumedMinutes / given) * 100)))
    : 0;
};

const TONES: readonly TileTone[] = ['rose', 'amber', 'lavender', 'green'];

/**
 * One tile per leave type of the chosen year (owner mockup "Balances", 10 Dec 2026): what is left
 * in large type, given and taken under it, and a bar of what is left.
 */
export const BalanceTiles = ({
  balances,
  types,
  t,
  language,
}: {
  readonly balances: readonly LeaveBalanceView[];
  readonly types: readonly LeaveTypeView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode =>
  balances.map((balance, index) => {
    const type = types.find((candidate) => candidate.leaveTypeId === balance.leaveTypeId);
    const given = givenOf(balance);
    const left =
      given > 0
        ? Math.round(Math.min(100, Math.max(0, (balance.availableMinutes / given) * 100)))
        : 0;

    return (
      <Tile
        key={`${balance.leaveTypeId}-${balance.leaveYearStart}`}
        icon={index === 0 ? 'calendar' : 'calendarPlus'}
        tone={TONES[index % TONES.length] ?? 'rose'}
        label={named(type?.name, language) ?? t('mine.type')}
        value={amountIn(type, balance.availableMinutes, t)}
      >
        <p className="text-xs text-muted-foreground">
          {t('balances.givenTaken', {
            given: amountIn(type, given, t),
            taken: amountIn(type, balance.consumedMinutes, t),
          })}
        </p>
        <div className="flex items-center gap-2">
          <div
            className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/70 dark:bg-black/30"
            role="img"
            aria-label={t('balances.leftOf', {
              left: amountIn(type, balance.availableMinutes, t),
              given: amountIn(type, given, t),
            })}
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${left}%` }} />
          </div>
          <span className="text-sm font-semibold">{left}%</span>
        </div>
        {balance.notYetEarnedMinutes === undefined ? null : (
          <p className="text-xs text-muted-foreground">
            {t('balances.toEarn', { days: amountIn(type, balance.notYetEarnedMinutes, t) })}
          </p>
        )}
      </Tile>
    );
  });

/** One leave type's row: given, taken, remaining, and the share used as a bar. */
const DetailRow = ({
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
  const share = usedShare(balance);

  return (
    <tr>
      <td>
        <span className="flex items-center gap-2 font-semibold">
          <span className="text-primary">
            <Icon name="calendar" size={18} />
          </span>
          {named(type?.name, language) ?? t('mine.type')}
        </span>
      </td>
      <td>{amountIn(type, givenOf(balance), t)}</td>
      <td>{amountIn(type, balance.consumedMinutes, t)}</td>
      <td>{amountIn(type, balance.availableMinutes, t)}</td>
      <td>
        <span className="flex items-center gap-2">
          <span className="w-10 text-sm font-semibold">{share}%</span>
          <span aria-hidden="true" className="h-2 w-24 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
          </span>
        </span>
      </td>
    </tr>
  );
};

/** Every leave type of the year in a table: given, taken, remaining, and the share used. */
export const LeaveDetails = ({
  balances,
  types,
  year,
  t,
  language,
}: {
  readonly balances: readonly LeaveBalanceView[];
  readonly types: readonly LeaveTypeView[];
  readonly year: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <Panel icon="chart" title={t('ui.balances.details', { year })}>
    {balances.length === 0 ? (
      <Empty icon="layers">{t('mine.noBalances')}</Empty>
    ) : (
      <div className="overflow-x-auto">
        <table className="me-table">
          <thead>
            <tr>
              <th scope="col">{t('mine.type')}</th>
              <th scope="col">{t('ui.balances.given')}</th>
              <th scope="col">{t('ui.balances.taken')}</th>
              <th scope="col">{t('ui.balances.remaining')}</th>
              <th scope="col">{t('ui.balances.used')}</th>
            </tr>
          </thead>
          <tbody>
            {balances.map((balance) => (
              <DetailRow
                key={`${balance.leaveTypeId}-${balance.leaveYearStart}`}
                balance={balance}
                type={types.find((one) => one.leaveTypeId === balance.leaveTypeId)}
                t={t}
                language={language}
              />
            ))}
          </tbody>
        </table>
      </div>
    )}
  </Panel>
);

/** The year to show, from the years the reader has: a plain GET form. */
export const LeaveYear = ({
  years,
  year,
  t,
  language,
}: {
  readonly years: readonly string[];
  readonly year: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <Panel
    icon="calendar"
    title={t('ui.balances.leaveYear')}
    actions={
      years.length > 1 ? (
        <form
          method="get"
          action={tabHref('balances', language).split('?')[0]}
          className="flex gap-2"
        >
          <input type="hidden" name="lang" value={language} />
          <label className="sr-only" htmlFor="leave-year">
            {t('ui.balances.leaveYear')}
          </label>
          <select
            id="leave-year"
            name="year"
            defaultValue={year}
            className="h-10 rounded-xl border border-border bg-card px-3"
          >
            {years.map((one) => (
              <option key={one} value={one}>
                {one}
              </option>
            ))}
          </select>
          <button type="submit" className="me-button me-button-outline h-10">
            {t('attendance.show')}
          </button>
        </form>
      ) : (
        <span className="rounded-xl border border-border px-3 py-2 font-semibold">{year}</span>
      )
    }
  >
    <p className="me-empty flex items-start gap-3 rounded-xl px-4 py-3 text-start text-sm">
      <Icon name="info" />
      {t('ui.balances.yearHint')}
    </p>
  </Panel>
);

/** Overtime minutes of one state in the year. */
export const overtimeMinutes = (
  claims: readonly ClaimView[],
  year: string,
  state: string,
): number =>
  claims
    .filter(
      (claim) =>
        claim.kind === 'overtime' && claim.workDate.startsWith(year) && claim.state === state,
    )
    .reduce((sum, claim) => sum + (claim.minutes ?? 0), 0);

/** Overtime this year (owner ask 7 Dec 2026, "extra hours"): approved, and still waiting. */
export const OvertimeSummary = ({
  claims,
  year,
  t,
}: {
  readonly claims: readonly ClaimView[];
  readonly year: string;
  readonly t: Translate;
}): ReactNode => (
  <Panel icon="clock" title={t('ui.balances.overtimeSummary', { year })}>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Tile
        icon="check"
        tone="green"
        label={t('ui.balances.approvedOvertime')}
        value={t('balances.hours', { hours: hoursOf(overtimeMinutes(claims, year, 'approved')) })}
      />
      <Tile
        icon="hourglass"
        tone="amber"
        label={t('ui.balances.waitingOvertime')}
        value={t('balances.hours', {
          hours: hoursOf(overtimeMinutes(claims, year, 'pending_approval')),
        })}
      />
    </div>
  </Panel>
);
