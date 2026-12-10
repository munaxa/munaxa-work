import type { ReactNode } from 'react';

import { Loans, type OwnLoan } from '../../payroll/loans';
import { moneyText } from '../../payroll/money';
import { Payslips } from '../../payroll/payslips';
import type { OwnPayslipSummary } from '../../payroll/views';
import { apiGet } from '../../shell/api';
import { mePage, type MeContext } from '../../shell/me-page';
import { Empty, PageBanner, Panel, Tile } from '../../shell/page-parts';

/**
 * The reader's pay (owner mockup "My Payslips", 10 Dec 2026): the last payslip in three numbers,
 * every finalized payslip with a way to open and download it, and loans and advances when there
 * are any. A role without the permission is told so, not shown an error.
 */
const PayPage = async ({ t, language }: MeContext): Promise<ReactNode> => {
  const [payslips, loans] = await Promise.all([
    apiGet<{ readonly items: readonly OwnPayslipSummary[] }>('/me/payroll/payslips'),
    apiGet<{ readonly items: readonly OwnLoan[] }>('/me/loans'),
  ]);
  const items = payslips.kind === 'ok' ? payslips.value.items : [];
  const last = items[0];

  return (
    <>
      <PageBanner icon="wallet" title={t('payslips.heading')} lead={t('ui.pay.lead')} />
      {payslips.kind === 'forbidden' ? (
        <Panel title={t('payslips.heading')}>
          <Empty>{t('pay.notOffered')}</Empty>
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Tile
              icon="layers"
              tone="rose"
              label={t('ui.pay.lastGross')}
              value={last === undefined ? '—' : moneyText(last.gross.amount, last.currencyCode)}
            />
            <Tile
              icon="percent"
              tone="amber"
              label={t('ui.pay.totalDeductions')}
              value={
                last === undefined ? '—' : moneyText(last.totalDeductions.amount, last.currencyCode)
              }
            />
            <Tile
              icon="wallet"
              tone="green"
              label={t('home.lastPay')}
              value={last === undefined ? '—' : moneyText(last.net.amount, last.currencyCode)}
            />
          </div>
          <Panel icon="calendar" title={t('ui.pay.periods')}>
            <Payslips payslips={items} t={t} language={language} />
          </Panel>
        </>
      )}
      {loans.kind === 'ok' && loans.value.items.length > 0 ? (
        <Panel id="loans" icon="coins" title={t('loans.heading')}>
          <p className="text-sm text-muted-foreground">{t('loans.lead')}</p>
          <Loans loans={loans.value.items} t={t} language={language} />
        </Panel>
      ) : null}
    </>
  );
};

export default mePage('pay', PayPage);
