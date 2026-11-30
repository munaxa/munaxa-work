import { Card, EmptyState, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { BASE_PATH } from '../shell/base-path';
import type { Language, Translate } from '../shell/locale';
import type { OwnPayslipSummary } from './views';

/** The reader's finalized payslips, most recent first, each opening its own lines. */
export const Payslips = ({
  payslips,
  t,
  language,
}: {
  readonly payslips: readonly OwnPayslipSummary[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  if (payslips.length === 0) {
    return (
      <Card className="p-4">
        <EmptyState title={t('payslips.none')} />
      </Card>
    );
  }
  return (
    <Card className="overflow-x-auto p-0">
      <Table>
        <THead>
          <TR>
            <TH>{t('payslips.period')}</TH>
            <TH>{t('payslips.paymentDate')}</TH>
            <TH>{t('payslips.gross')}</TH>
            <TH>{t('payslips.deductions')}</TH>
            <TH>{t('payslips.net')}</TH>
          </TR>
        </THead>
        <TBody>
          {payslips.map((payslip) => (
            <TR key={payslip.payrollResultId}>
              <TD>
                <a
                  className="underline underline-offset-4"
                  href={`${BASE_PATH}/payslips/${encodeURIComponent(payslip.payrollResultId)}?lang=${language}`}
                >
                  {payslip.periodCode}
                </a>
              </TD>
              <TD>
                <time dateTime={payslip.paymentDate}>{payslip.paymentDate}</time>
              </TD>
              <TD>{`${payslip.gross.amount} ${payslip.currencyCode}`}</TD>
              <TD>{`${payslip.totalDeductions.amount} ${payslip.currencyCode}`}</TD>
              <TD>
                <strong>{`${payslip.net.amount} ${payslip.currencyCode}`}</strong>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </Card>
  );
};
