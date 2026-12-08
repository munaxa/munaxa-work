import type { LoanView } from '@work/loans/contracts';
import type { ReactNode } from 'react';

import { FormCard, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { cancelLoan } from './actions';
import { moneyText, monthText } from './money';

const Row = ({ label, value }: { readonly label: string; readonly value: string }): ReactNode => (
  <div className="flex justify-between gap-4 border-b border-border py-2 text-sm last:border-0">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="tabular-nums">{value}</dd>
  </div>
);

/** The terms and where the loan stands. */
export const LoanSummary = ({
  t,
  language,
  loan,
  name,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly loan: LoanView;
  readonly name: string;
}): ReactNode => (
  <dl className="rounded-xl border border-border bg-card px-4">
    <Row label={t('admin.loans.column.employee')} value={name} />
    <Row label={t('admin.loans.column.kind')} value={t(`admin.loans.kind.${loan.kind}`)} />
    <Row label={t('admin.loans.column.amount')} value={moneyText(loan.amount)} />
    <Row
      label={t('admin.loans.column.instalment')}
      value={`${String(loan.instalmentCount)} × ${moneyText(loan.instalment)}`}
    />
    <Row label={t('admin.loans.firstPeriod')} value={monthText(loan.firstPeriod, language)} />
    <Row label={t('admin.loans.column.repaid')} value={moneyText(loan.repaid)} />
    <Row label={t('admin.loans.column.remaining')} value={moneyText(loan.remaining)} />
    <Row label={t('admin.loans.column.state')} value={t(`admin.loans.state.${loan.state}`)} />
    {loan.note === undefined ? null : <Row label={t('admin.loans.note')} value={loan.note} />}
    {loan.cancelReason === undefined ? null : (
      <Row label={t('admin.loans.cancelReason')} value={loan.cancelReason} />
    )}
  </dl>
);

/** Months repaid (from finalized payroll) and months still to come. */
export const LoanSchedule = ({
  t,
  language,
  loan,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly loan: LoanView;
}): ReactNode => {
  const lines = [
    ...loan.repayments.map((line) => ({ ...line, done: true })),
    ...loan.upcoming.map((line) => ({ ...line, done: false })),
  ];
  if (!loan.repaymentsKnown) {
    return <p className="text-sm text-muted-foreground">{t('admin.loans.payrollUnknown')}</p>;
  }
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{t('admin.loans.schedule')}</h2>
      <p className="text-sm text-muted-foreground">{t('admin.loans.scheduleLead')}</p>
      <ol className="rounded-xl border border-border bg-card px-4">
        {lines.map((line, index) => (
          <li
            key={`${line.period}-${String(index)}`}
            className="flex justify-between gap-4 border-b border-border py-2 text-sm last:border-0"
          >
            <span>{monthText(line.period, language)}</span>
            <span className="tabular-nums">
              {moneyText(line.amount)} · {t(line.done ? 'admin.loans.taken' : 'admin.loans.due')}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
};

/** Cancelling is for a loan recorded by mistake, before payroll took anything. */
export const CancelLoanForm = ({
  t,
  loan,
  back,
}: {
  readonly t: Translate;
  readonly loan: LoanView;
  readonly back: string;
}): ReactNode =>
  loan.state !== 'active' || loan.repayments.length > 0 || !loan.repaymentsKnown ? null : (
    <FormCard
      title={t('admin.loans.cancel')}
      description={t('admin.loans.cancelLead')}
      action={cancelLoan}
      back={back}
      submitLabel={t('admin.loans.cancel')}
    >
      <input type="hidden" name="loanId" value={loan.loanId} />
      <input type="hidden" name="expectedVersion" value={String(loan.version)} />
      <TextInput name="reason" label={t('admin.loans.cancelReason')} required maxLength={300} />
    </FormCard>
  );
