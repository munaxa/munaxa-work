import { Card, EmptyState } from '@munaxa/ui';
import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import { fromMinor } from './money';

/** One of the reader's loans, as `GET /me/loans` answers it (Loans' `LoanView`). */
interface Money {
  readonly amountMinor: string;
  readonly currencyCode: string;
  readonly currencyExponent: number;
}

export interface OwnLoan {
  readonly loanId: string;
  readonly kind: string;
  readonly amount: Money;
  readonly instalmentCount: number;
  readonly instalment: Money;
  readonly state: string;
  readonly repaymentsKnown: boolean;
  readonly repaid?: Money;
  readonly remaining?: Money;
  readonly repayments: readonly { readonly period: string; readonly amount: Money }[];
  readonly upcoming: readonly { readonly period: string; readonly amount: Money }[];
}

const money = (value: Money | undefined): string =>
  value === undefined
    ? '—'
    : `${fromMinor(value.amountMinor, value.currencyExponent) ?? value.amountMinor} ${value.currencyCode}`;

const month = (period: string, language: Language): string => {
  const [year, number] = period.split('-').map(Number);
  if (year === undefined || number === undefined) return period;
  return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString(
    language === 'ar' ? 'ar' : 'en-GB',
    { month: 'long', year: 'numeric', timeZone: 'UTC' },
  );
};

const LoanCard = ({
  loan,
  t,
  language,
}: {
  readonly loan: OwnLoan;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <Card className="flex flex-col gap-2 p-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <strong>{t(`loans.kind.${loan.kind}`)}</strong>
      <span className="text-sm text-muted-foreground">{t(`loans.state.${loan.state}`)}</span>
    </div>
    <p className="text-sm tabular-nums">
      {t('loans.amount')}: {money(loan.amount)} · {t('loans.instalments')}: {loan.instalmentCount} ×{' '}
      {money(loan.instalment)}
    </p>
    {loan.repaymentsKnown ? (
      <>
        <p className="text-sm tabular-nums">
          {t('loans.repaid')}: {money(loan.repaid)} ·{' '}
          <strong>
            {t('loans.remaining')}: {money(loan.remaining)}
          </strong>
        </p>
        <ol className="text-sm">
          {[
            ...loan.repayments.map((line) => ({ ...line, done: true })),
            ...loan.upcoming.map((line) => ({ ...line, done: false })),
          ].map((line, index) => (
            <li
              key={`${line.period}-${String(index)}`}
              className="flex justify-between gap-4 py-0.5"
            >
              <span>{month(line.period, language)}</span>
              <span className="tabular-nums">
                {money(line.amount)} · {t(line.done ? 'loans.taken' : 'loans.due')}
              </span>
            </li>
          ))}
        </ol>
      </>
    ) : (
      <p className="text-sm text-muted-foreground">{t('loans.unknown')}</p>
    )}
  </Card>
);

/** The reader's loans and advances: what they owe and when it clears (owner, 8 Dec 2026). */
export const Loans = ({
  loans,
  t,
  language,
}: {
  readonly loans: readonly OwnLoan[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode =>
  loans.length === 0 ? (
    <Card className="p-4">
      <EmptyState title={t('loans.none')} />
    </Card>
  ) : (
    <div className="flex flex-col gap-3">
      {loans.map((loan) => (
        <LoanCard key={loan.loanId} loan={loan} t={t} language={language} />
      ))}
    </div>
  );
