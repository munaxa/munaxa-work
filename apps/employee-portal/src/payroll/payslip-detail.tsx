import { Card, StatCard, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';
import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import type { OwnPayslipLine, OwnPayslipView } from './views';

type Line = OwnPayslipLine;

/** A line's label: our own words for a code we know, the code itself for one we do not. */
const labelOf = (code: string, t: Translate): string => {
  const key = `payslips.codes.${code}`;
  const text = t(key);

  return text === key ? code : text;
};

const Lines = ({
  title,
  lines,
  payslip,
  t,
  minus = false,
}: {
  readonly title: string;
  readonly lines: readonly Line[];
  readonly payslip: OwnPayslipView;
  readonly t: Translate;
  /** Taken off: amounts shown as minus. */
  readonly minus?: boolean;
}): ReactNode => (
  <Card className="overflow-x-auto p-0">
    <Table>
      <THead>
        <TR>
          <TH>{title}</TH>
          <TH>{t('payslips.amount')}</TH>
        </TR>
      </THead>
      <TBody>
        {lines.map((line) => (
          <TR key={line.lineId}>
            {/* One plain line per item, no calculation text (owner, 8 Dec 2026). */}
            <TD>{labelOf(line.code, t)}</TD>
            <TD className="whitespace-nowrap align-top" dir="ltr">
              {`${minus ? '-' : ''}${line.amount.amount} ${payslip.currencyCode}`}
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  </Card>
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
}): ReactNode => (
  <div className="space-y-4">
    <p className="text-sm opacity-80">
      {t('payslips.covers', {
        from: payslip.periodStart,
        to: payslip.periodEnd,
        paid: payslip.paymentDate,
      })}
    </p>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <StatCard
        label={t('payslips.gross')}
        value={`${payslip.gross.amount} ${payslip.currencyCode}`}
      />
      <StatCard
        label={t('payslips.deductions')}
        value={`${payslip.totalDeductions.amount} ${payslip.currencyCode}`}
      />
      <StatCard label={t('payslips.net')} value={`${payslip.net.amount} ${payslip.currencyCode}`} />
    </div>
    <Lines title={t('payslips.earnings')} lines={payslip.earnings} payslip={payslip} t={t} />
    {payslip.deductions.length === 0 ? null : (
      <Lines
        title={t('payslips.deductionLines')}
        lines={payslip.deductions}
        payslip={payslip}
        t={t}
        minus
      />
    )}
    <p className="text-xs opacity-70">{t('payslips.employerNote')}</p>
  </div>
);
