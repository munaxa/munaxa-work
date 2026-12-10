import type { ReactNode } from 'react';

import { BASE_PATH } from '../shell/base-path';
import { Icon } from '../shell/icons';
import type { Language, Translate } from '../shell/locale';
import { Empty } from '../shell/page-parts';
import { moneyText } from './money';
import type { OwnPayslipSummary } from './views';

const detailHref = (payslip: OwnPayslipSummary, language: Language): string =>
  `${BASE_PATH}/payslips/${encodeURIComponent(payslip.payrollResultId)}?lang=${language}`;

/** Open the payslip, or download it as a PDF. */
const RowActions = ({
  payslip,
  t,
  language,
}: {
  readonly payslip: OwnPayslipSummary;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <span className="flex gap-2">
    <a
      href={detailHref(payslip, language)}
      className="flex size-9 items-center justify-center rounded-full border border-border bg-card text-primary hover:bg-primary/10"
      title={t('ui.pay.open', { period: payslip.periodCode })}
    >
      <Icon name="eye" size={18} />
      <span className="sr-only">{t('ui.pay.open', { period: payslip.periodCode })}</span>
    </a>
    <a
      href={`${BASE_PATH}/payslips/${encodeURIComponent(payslip.payrollResultId)}/print?lang=${language}`}
      className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary hover:bg-primary/20"
      title={t('ui.pay.download', { period: payslip.periodCode })}
    >
      <Icon name="download" size={18} />
      <span className="sr-only">{t('ui.pay.download', { period: payslip.periodCode })}</span>
    </a>
  </span>
);

/**
 * The reader's finalized payslips, most recent first (owner mockup "My Payslips", 10 Dec 2026):
 * the period, the day it was paid, gross, deductions and net, with a way to open it and one to
 * download it as a PDF.
 */
export const Payslips = ({
  payslips,
  t,
  language,
}: {
  readonly payslips: readonly OwnPayslipSummary[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  if (payslips.length === 0) return <Empty icon="wallet">{t('payslips.none')}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="me-table">
        <thead>
          <tr>
            <th scope="col">{t('payslips.period')}</th>
            <th scope="col">{t('payslips.paymentDate')}</th>
            <th scope="col">{t('payslips.gross')}</th>
            <th scope="col">{t('payslips.deductions')}</th>
            <th scope="col">{t('payslips.net')}</th>
            <th scope="col">{t('ui.pay.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {payslips.map((payslip, index) => (
            <tr key={payslip.payrollResultId} className={index === 0 ? 'bg-primary/5' : undefined}>
              <td className="font-semibold">
                <a className="hover:underline" href={detailHref(payslip, language)}>
                  {payslip.periodCode}
                </a>
              </td>
              <td>
                <time dateTime={payslip.paymentDate}>{payslip.paymentDate}</time>
              </td>
              <td dir="ltr" className="text-start">
                {moneyText(payslip.gross.amount, payslip.currencyCode)}
              </td>
              <td dir="ltr" className="text-start">
                {moneyText(payslip.totalDeductions.amount, payslip.currencyCode)}
              </td>
              <td dir="ltr" className="text-start font-bold text-emerald-700 dark:text-emerald-400">
                {moneyText(payslip.net.amount, payslip.currencyCode)}
              </td>
              <td>
                <RowActions payslip={payslip} t={t} language={language} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
