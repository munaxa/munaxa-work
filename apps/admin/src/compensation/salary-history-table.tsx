import type { ReactNode } from 'react';
import type { CompensationComponentView } from '@work/compensation/contracts';

import {
  differenceOf,
  raisesOf,
  salaryMoney,
  type SalaryHistory,
  type SalaryLine,
} from './salary-history';

/** The salary history as a table (owner test 20 Dec 2026, item 10b). */

type Translate = (key: string) => string;

const COLUMNS = ['from', 'what', 'amount', 'change', 'why', 'enteredBy', 'approvedBy'] as const;

const CELL = 'px-3 py-2.5 text-start align-top';

const dateIn = (date: string, language: string): string =>
  new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString(
    language === 'ar' ? 'ar' : 'en-GB',
    { timeZone: 'UTC' },
  );

const reasonText = (t: Translate, reason: string | undefined): string => {
  if (reason === undefined) return '—';
  const words = t(`admin.adjustment.reasons.${reason}`);
  return words.startsWith('admin.') ? reason : words;
};

const decision = (t: Translate, line: SalaryLine): string => {
  if (line.approvalState === 'approved') {
    return line.approvedBy ?? t('admin.salaryHistory.approved');
  }
  return t(
    line.approvalState === 'not_required'
      ? 'admin.salaryHistory.noApproval'
      : 'admin.salaryHistory.waiting',
  );
};

const LineRow = ({
  t,
  language,
  line,
  label,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly line: SalaryLine;
  readonly label: string;
}): ReactNode => (
  <tr className="border-t border-border">
    <td className={`${CELL} whitespace-nowrap`}>
      <bdi>{dateIn(line.effectiveFrom, language)}</bdi>
    </td>
    <td className={CELL}>
      {t(
        line.previous === undefined
          ? 'admin.salaryHistory.starting'
          : 'admin.salaryHistory.changed',
      )}
      <span className="block text-xs text-muted-foreground">{label}</span>
    </td>
    <td className={`${CELL} whitespace-nowrap`}>
      {line.previous === undefined ? null : (
        <span className="text-muted-foreground">
          <bdi>{salaryMoney(line.previous)}</bdi> →{' '}
        </span>
      )}
      <bdi className="font-semibold">{salaryMoney(line.amount)}</bdi>
    </td>
    <td className={`${CELL} whitespace-nowrap`}>
      <bdi>{differenceOf(line) ?? '—'}</bdi>
    </td>
    <td className={CELL}>
      {reasonText(t, line.reason)}
      {line.note === undefined ? null : (
        <span className="block text-xs text-muted-foreground">{line.note}</span>
      )}
    </td>
    <td className={CELL}>{line.enteredBy ?? '—'}</td>
    <td className={CELL}>{decision(t, line)}</td>
  </tr>
);

/** The starting salary and every change after it, with the count of raises. */
export const SalaryHistoryTable = ({
  t,
  language,
  history,
  components,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly history: SalaryHistory;
  readonly components: readonly CompensationComponentView[];
}): ReactNode => {
  if (history.lines.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('admin.salaryHistory.none')}</p>;
  }
  const label = (componentId: string): string => {
    const found = components.find((one) => one.componentId === componentId);
    return found === undefined ? '' : language === 'ar' ? found.name.ar : found.name.en;
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        {t('admin.salaryHistory.raises').replace('{count}', String(raisesOf(history.lines)))}
      </p>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[48rem] border-collapse text-sm">
          <thead className="bg-muted/60 text-xs font-semibold text-muted-foreground uppercase">
            <tr>
              {COLUMNS.map((column) => (
                <th key={column} scope="col" className={CELL}>
                  {t(`admin.salaryHistory.column.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {history.lines.map((line) => (
              <LineRow
                key={line.recurringId}
                {...{ t, language, line }}
                label={label(line.componentId)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
