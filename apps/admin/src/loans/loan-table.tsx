import type { LoanView } from '@work/loans/contracts';
import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import { moneyText, monthText } from './money';

const LoanRow = ({
  t,
  language,
  loan,
  names,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly loan: LoanView;
  readonly names: ReadonlyMap<string, string>;
}): ReactNode => (
  <tr className="border-t border-border">
    <td className="px-3 py-2">
      <a
        className="underline underline-offset-4"
        href={`/loans/${encodeURIComponent(loan.loanId)}?lang=${language}`}
      >
        {names.get(loan.employmentId) ?? t('admin.loans.unknownEmployee')}
      </a>
    </td>
    <td className="px-3 py-2">{t(`admin.loans.kind.${loan.kind}`)}</td>
    <td className="px-3 py-2 tabular-nums">{moneyText(loan.amount)}</td>
    <td className="px-3 py-2 tabular-nums">
      {loan.instalmentCount} × {moneyText(loan.instalment)}
    </td>
    <td className="px-3 py-2 tabular-nums">{moneyText(loan.repaid)}</td>
    <td className="px-3 py-2 tabular-nums">{moneyText(loan.remaining)}</td>
    <td className="px-3 py-2">
      {loan.upcoming[0] === undefined ? '—' : monthText(loan.upcoming[0].period, language)}
    </td>
    <td className="px-3 py-2">{t(`admin.loans.state.${loan.state}`)}</td>
  </tr>
);

/** The loans as a table: who, what, how much is repaid and owed, and the next month due. */
export const LoanTable = ({
  t,
  language,
  loans,
  names,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly loans: readonly LoanView[];
  readonly names: ReadonlyMap<string, string>;
}): ReactNode =>
  loans.length === 0 ? (
    <p className="text-sm text-muted-foreground">{t('admin.loans.empty')}</p>
  ) : (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="text-start text-muted-foreground">
          <tr>
            {[
              'employee',
              'kind',
              'amount',
              'instalment',
              'repaid',
              'remaining',
              'next',
              'state',
            ].map((column) => (
              <th key={column} className="px-3 py-2 text-start font-medium">
                {t(`admin.loans.column.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loans.map((loan) => (
            <LoanRow key={loan.loanId} t={t} language={language} loan={loan} names={names} />
          ))}
        </tbody>
      </table>
    </div>
  );
