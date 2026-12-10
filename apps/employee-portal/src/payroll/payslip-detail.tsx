import type { ReactNode } from 'react';

import { Icon } from '../shell/icons';
import type { Language, Translate } from '../shell/locale';
import { Panel, Tile } from '../shell/page-parts';
import { moneyText } from './money';
import type { OwnPayslipLine, OwnPayslipView } from './views';

/** A line's label: our own words for a code we know, the code itself for one we do not. */
const labelOf = (code: string, t: Translate): string => {
  const key = `payslips.codes.${code}`;
  const text = t(key);

  return text === key ? code : text;
};

const Lines = ({
  icon,
  title,
  heading,
  lines,
  total,
  totalLabel,
  currency,
  t,
}: {
  readonly icon: 'layers' | 'percent';
  readonly title: string;
  readonly heading: string;
  readonly lines: readonly OwnPayslipLine[];
  readonly total: string;
  readonly totalLabel: string;
  readonly currency: string;
  readonly t: Translate;
}): ReactNode => (
  <Panel icon={icon} title={title}>
    <div className="overflow-x-auto">
      <table className="me-table">
        <thead>
          <tr>
            <th scope="col">{heading}</th>
            <th scope="col" className="text-end">
              {t('payslips.amount')}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.lineId}>
              {/* One plain line per item, no calculation text (owner, 8 Dec 2026). */}
              <td>{labelOf(line.code, t)}</td>
              <td className="text-end whitespace-nowrap" dir="ltr">
                {moneyText(line.amount.amount, currency)}
              </td>
            </tr>
          ))}
          <tr>
            <td className="me-tone-rose rounded-s-xl font-bold">{totalLabel}</td>
            <td
              className="me-tone-rose rounded-e-xl text-end font-bold whitespace-nowrap"
              dir="ltr"
            >
              {total}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </Panel>
);

/** One payslip: the three totals, then every earning and deduction, one plain line each. */
export const PayslipDetail = ({
  payslip,
  t,
}: {
  readonly payslip: OwnPayslipView;
  readonly t: Translate;
  /** Kept for the caller; the labels come from `t`. */
  readonly language?: Language;
}): ReactNode => {
  const money = (amount: string): string => moneyText(amount, payslip.currencyCode);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Tile
          icon="layers"
          tone="rose"
          label={t('payslips.gross')}
          value={money(payslip.gross.amount)}
        />
        <Tile
          icon="percent"
          tone="amber"
          label={t('payslips.deductions')}
          value={money(payslip.totalDeductions.amount)}
        />
        <Tile
          icon="wallet"
          tone="green"
          label={t('payslips.net')}
          value={money(payslip.net.amount)}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Lines
          icon="layers"
          title={t('payslips.earnings')}
          heading={t('ui.pay.earning')}
          lines={payslip.earnings}
          total={money(payslip.gross.amount)}
          totalLabel={t('ui.pay.totalEarnings')}
          currency={payslip.currencyCode}
          t={t}
        />
        <Lines
          icon="percent"
          title={t('payslips.deductionLines')}
          heading={t('ui.pay.deduction')}
          lines={payslip.deductions}
          total={money(payslip.totalDeductions.amount)}
          totalLabel={t('ui.pay.totalDeductions')}
          currency={payslip.currencyCode}
          t={t}
        />
      </div>
      <p className="me-empty flex items-start gap-3 rounded-xl px-4 py-3 text-start text-sm">
        <Icon name="info" />
        {t('payslips.employerNote')}
      </p>
    </>
  );
};
