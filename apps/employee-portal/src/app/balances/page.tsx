import type { ReactNode } from 'react';

import type { ClaimView } from '../../claims/views';
import {
  BalanceTiles,
  LeaveDetails,
  LeaveYear,
  OvertimeSummary,
  overtimeMinutes,
  yearsOf,
} from '../../leave/balances';
import type { LeaveBalanceView, LeaveTypeView, Paged } from '../../leave/views';
import { apiGet } from '../../shell/api';
import { Icon } from '../../shell/icons';
import { hoursOf } from '../../shell/locale';
import { mePage, single, valueOf, type MeContext } from '../../shell/me-page';
import { PageBanner, Panel, Tile } from '../../shell/page-parts';

/** The leave year asked for when the reader has balances in it; else their latest, or this year. */
const yearShown = (years: readonly string[], asked: string | undefined): string =>
  asked !== undefined && years.includes(asked)
    ? asked
    : (years[0] ?? new Date().toISOString().slice(0, 4));

/**
 * Leave balances and extra hours (owner mockup "Balances", 10 Dec 2026): a tile per leave type,
 * extra hours and overtime waiting, the year's table, the year to show, and the overtime summary.
 * Extra hours are the overtime hours approved this year, as the page has called them since 7 Dec.
 */
const BalancesPage = async ({ t, language, parameters }: MeContext): Promise<ReactNode> => {
  const [balances, types, claims] = await Promise.all([
    apiGet<Paged<LeaveBalanceView>>('/me/leave/balances'),
    apiGet<Paged<LeaveTypeView>>('/me/leave/types'),
    apiGet<readonly ClaimView[]>('/me/leave/claims'),
  ]);
  const all = valueOf(balances)?.items ?? [];
  const years = yearsOf(all);
  const year = yearShown(years, single(parameters['year']));
  const shown = all.filter((balance) => balance.leaveYearStart.startsWith(year));
  const typeList = valueOf(types)?.items ?? [];
  const claimList = valueOf(claims) ?? [];
  const claimsOffered = claims.kind !== 'forbidden';

  return (
    <>
      <PageBanner icon="layers" title={t('mine.balances')} lead={t('ui.balances.lead')} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BalanceTiles balances={shown} types={typeList} t={t} language={language} />
        {claimsOffered ? (
          <>
            <Tile
              icon="clock"
              tone="green"
              label={t('balances.extraHours')}
              value={t('balances.hours', {
                hours: hoursOf(overtimeMinutes(claimList, year, 'approved')),
              })}
            />
            <Tile
              icon="hourglass"
              tone="amber"
              label={t('ui.balances.waitingOvertimeShort')}
              value={t('balances.hours', {
                hours: hoursOf(overtimeMinutes(claimList, year, 'pending_approval')),
              })}
            />
          </>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <LeaveDetails balances={shown} types={typeList} year={year} t={t} language={language} />
        <LeaveYear years={years} year={year} t={t} language={language} />
        {claimsOffered ? (
          <>
            <OvertimeSummary claims={claimList} year={year} t={t} />
            <Panel icon="zap" title={t('balances.extraHours')}>
              <p className="me-empty flex items-start gap-3 rounded-xl px-4 py-3 text-start text-sm">
                <Icon name="info" />
                {t('ui.balances.extraHint')}
              </p>
            </Panel>
          </>
        ) : null}
      </div>
    </>
  );
};

export default mePage('balances', BalancesPage);
