import { Badge, Card, StatCard, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';
import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import { fromMinor, percentOf } from './money';
import type { OwnPayslipLine, OwnPayslipView, OwnStatutoryDetail } from './views';

type Line = OwnPayslipLine;
type Statutory = OwnStatutoryDetail;

/** A line's label: our own words for a code we know, the code itself for one we do not. */
const labelOf = (code: string, t: Translate): string => {
  const key = `payslips.codes.${code}`;
  const text = t(key);

  return text === key ? code : text;
};

/**
 * How a statutory figure was worked out, in the reader's language, as the country pack wrote it.
 *
 * The employer's share is shown and labelled as the employer's: it is never part of the deductions
 * or of net pay. Warnings arrive as codes; the reader is told only that payroll flagged the line.
 */
const HowWorkedOut = ({
  statutory,
  exponent,
  currency,
  t,
  language,
}: {
  readonly statutory: Statutory;
  readonly exponent: number;
  readonly currency: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const wage =
    statutory.contributionWageMinor === undefined
      ? undefined
      : fromMinor(statutory.contributionWageMinor, exponent);
  const employer =
    statutory.employerContributionMinor === undefined
      ? undefined
      : fromMinor(statutory.employerContributionMinor, exponent);

  return (
    <div className="mt-1 space-y-1 text-sm opacity-80">
      <p>{language === 'ar' ? statutory.explanationAr : statutory.explanationEn}</p>
      <ul className="list-disc ps-5">
        {wage === undefined ? null : (
          <li>{t('payslips.contributionWage', { amount: `${wage} ${currency}` })}</li>
        )}
        {statutory.employeeRateBasisPoints === undefined ? null : (
          <li>
            {t('payslips.employeeRate', { rate: percentOf(statutory.employeeRateBasisPoints) })}
          </li>
        )}
        {statutory.employerRateBasisPoints === undefined ? null : (
          <li>
            {t('payslips.employerRate', { rate: percentOf(statutory.employerRateBasisPoints) })}
          </li>
        )}
        {employer === undefined ? null : (
          <li>{t('payslips.employerContribution', { amount: `${employer} ${currency}` })}</li>
        )}
      </ul>
      {!statutory.flaggedForReview ? null : <Badge tone="warning">{t('payslips.flagged')}</Badge>}
    </div>
  );
};

const Lines = ({
  title,
  lines,
  payslip,
  t,
  language,
}: {
  readonly title: string;
  readonly lines: readonly Line[];
  readonly payslip: OwnPayslipView;
  readonly t: Translate;
  readonly language: Language;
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
            <TD>
              <div>{labelOf(line.code, t)}</div>
              {line.statutory === undefined ? null : (
                <HowWorkedOut
                  statutory={line.statutory}
                  exponent={payslip.currencyExponent}
                  currency={payslip.currencyCode}
                  t={t}
                  language={language}
                />
              )}
            </TD>
            <TD className="whitespace-nowrap align-top">{`${line.amount.amount} ${payslip.currencyCode}`}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  </Card>
);

/** One payslip: the three totals, then every earning and deduction, each explaining itself. */
export const PayslipDetail = ({
  payslip,
  t,
  language,
}: {
  readonly payslip: OwnPayslipView;
  readonly t: Translate;
  readonly language: Language;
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
    <Lines
      title={t('payslips.earnings')}
      lines={payslip.earnings}
      payslip={payslip}
      t={t}
      language={language}
    />
    {payslip.deductions.length === 0 ? null : (
      <Lines
        title={t('payslips.deductionLines')}
        lines={payslip.deductions}
        payslip={payslip}
        t={t}
        language={language}
      />
    )}
    <p className="text-xs opacity-70">{t('payslips.employerNote')}</p>
  </div>
);
