import type { LoanView, MoneyView } from '@work/loans/contracts';
import type { ReactNode } from 'react';

import type { JobPerson } from '../shell/choices';
import { JobName } from '../shell/job-name';
import { StatusPill } from '../shell/page-parts';
import { StatBoard } from '../shell/stat-board';
import { UiIcon } from '../shell/ui-icons';
import type { Language, Translate } from '../shell/locale';
import { moneyText, monthText } from './money';

/**
 * Loans and advances laid out like Payroll (owner test, 14 Dec 2026: "redesign the loan and
 * advances also"): one big card for what is still owed, the counts beside it, then every loan in
 * one table with how far it is repaid.
 *
 * The figures add up the loans on this page only, per currency, from the amounts the API sent:
 * nothing is estimated, and a currency is never added to another.
 */

const add = (total: Map<string, MoneyView>, money: MoneyView | undefined): void => {
  if (money === undefined) return;
  const before = total.get(money.currencyCode);
  const sum = BigInt(before?.amountMinor ?? '0') + BigInt(money.amountMinor);
  total.set(money.currencyCode, { ...money, amountMinor: sum.toString() });
};

const sumText = (total: Map<string, MoneyView>): string | undefined =>
  total.size === 0 ? undefined : [...total.values()].map(moneyText).join(' · ');

/** The amount without its currency when there is one currency, so it fits a small card. */
const figureOf = (
  label: string,
  total: Map<string, MoneyView>,
): { readonly label: string; readonly value: string | undefined } => {
  const only = total.size === 1 ? [...total.values()][0] : undefined;
  if (only === undefined) return { label, value: sumText(total) };
  return { label: `${label} (${only.currencyCode})`, value: moneyText(only).replace(/ \S+$/u, '') };
};

export const LoanFigures = ({
  t,
  loans,
}: {
  readonly t: Translate;
  readonly loans: readonly LoanView[];
}): ReactNode => {
  const active = loans.filter((loan) => loan.state === 'active');
  const owed = new Map<string, MoneyView>();
  const lent = new Map<string, MoneyView>();
  const repaid = new Map<string, MoneyView>();
  for (const loan of active) {
    add(owed, loan.remaining);
    add(lent, loan.amount);
    add(repaid, loan.repaid);
  }
  const advances = active.filter((loan) => loan.kind === 'advance').length;
  return (
    <StatBoard
      lead={{
        key: 'owed',
        label: t('admin.loans.figure.owed'),
        value: sumText(owed) ?? '—',
        hint: t('admin.loans.figure.owedHint'),
      }}
      figures={[
        { key: 'active', label: t('admin.loans.figure.active'), value: active.length },
        { key: 'advances', label: t('admin.loans.figure.advances'), value: advances },
        { key: 'lent', ...figureOf(t('admin.loans.figure.lent'), lent) },
        { key: 'repaid', ...figureOf(t('admin.loans.figure.repaid'), repaid) },
      ]}
    />
  );
};

/** How much of the amount is repaid, as a bar and a share. */
const Progress = ({ loan }: { readonly loan: LoanView }): ReactNode => {
  const whole = BigInt(loan.amount.amountMinor);
  const done = loan.repaid === undefined ? undefined : BigInt(loan.repaid.amountMinor);
  if (done === undefined || whole <= 0n) return <span className="text-muted-foreground">—</span>;
  const percent = Number((done * 100n) / whole);
  return (
    <span className="flex min-w-36 flex-col gap-1">
      <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <bdi>{moneyText(loan.repaid)}</bdi>
        <bdi>{`${String(percent)}%`}</bdi>
      </span>
      <span className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span
          className="block h-full rounded-full bg-primary"
          style={{ width: `${String(Math.min(100, percent))}%` }}
        />
      </span>
    </span>
  );
};

const COLUMNS = ['employee', 'kind', 'amount', 'repaid', 'remaining', 'next', 'state'] as const;

const LoanRow = ({
  t,
  language,
  loan,
  job,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly loan: LoanView;
  readonly job: JobPerson | undefined;
}): ReactNode => {
  const href = `/loans/${encodeURIComponent(loan.loanId)}?lang=${language}`;
  const next = loan.upcoming[0];
  return (
    <tr>
      <td className="whitespace-nowrap">
        <JobName job={job} employmentId={loan.employmentId} />
      </td>
      <td>
        <span className="inline-flex rounded-full bg-muted px-3 py-1 text-xs font-semibold whitespace-nowrap">
          {t(`admin.loans.kind.${loan.kind}`)}
        </span>
      </td>
      <td className="whitespace-nowrap tabular-nums">
        <span className="flex flex-col">
          <bdi className="font-semibold">{moneyText(loan.amount)}</bdi>
          <bdi className="text-xs text-muted-foreground">
            {`${String(loan.instalmentCount)} × ${moneyText(loan.instalment)}`}
          </bdi>
        </span>
      </td>
      <td>
        <Progress loan={loan} />
      </td>
      <td className="whitespace-nowrap font-semibold tabular-nums">
        <bdi>{moneyText(loan.remaining)}</bdi>
      </td>
      <td className="whitespace-nowrap">
        {next === undefined ? '—' : monthText(next.period, language)}
      </td>
      <td>
        <StatusPill tone={loan.state === 'active' ? 'warning' : 'muted'}>
          {t(`admin.loans.state.${loan.state}`)}
        </StatusPill>
      </td>
      <td className="text-end">
        <a
          href={href}
          className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-primary hover:underline"
        >
          {t('admin.loans.open')}
          <UiIcon name="arrowRight" size={16} className="rtl:-scale-x-100" />
        </a>
      </td>
    </tr>
  );
};

export const LoanList = ({
  t,
  language,
  loans,
  jobs,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly loans: readonly LoanView[];
  readonly jobs: ReadonlyMap<string, JobPerson>;
}): ReactNode =>
  loans.length === 0 ? (
    <p className="text-sm text-muted-foreground">{t('admin.loans.empty')}</p>
  ) : (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] text-sm">
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <th key={column} className="text-start">
                {t(`admin.loans.column.${column}`)}
              </th>
            ))}
            <th>
              <span className="sr-only">{t('admin.loans.open')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {loans.map((loan) => (
            <LoanRow
              key={loan.loanId}
              t={t}
              language={language}
              loan={loan}
              job={jobs.get(loan.employmentId)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
