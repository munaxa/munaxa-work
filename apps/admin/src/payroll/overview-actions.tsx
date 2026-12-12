import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { PayrollPeriodView } from '@work/payroll/contracts';

import { CardHeading } from '../home/today';
import { navIcon } from '../shell/nav-icons';
import type { PayrollProps } from './frame';
import type { Language } from './locale';
import { money, monthName, type RunMoney, type RunWithMoney } from './overview';

/** The Overview's quick actions and what the law takes (owner pick 9 Dec 2026). */

const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  Object.entries(values).reduce(
    (out, [key, value]) => out.replaceAll(`{${key}}`, String(value)),
    text,
  );

const monthOf = (chosen: PayrollPeriodView | undefined, language: Language): string =>
  chosen === undefined ? '' : monthName(chosen, language);

export interface QuickAction {
  readonly key: string;
  readonly href: string;
  readonly icon: string;
}

/** Shortcuts to work that already has its own screen. */
export const QuickActions = ({
  t,
  actions,
}: PayrollProps & { readonly actions: readonly QuickAction[] }): ReactNode =>
  actions.length === 0 ? null : (
    <Card className="flex flex-col gap-4 rounded-2xl p-5">
      <CardHeading title={t('admin.payrollOverview.quick')} />
      <ul className="grid grid-cols-2 gap-2.5">
        {actions.map((action) => (
          <li key={action.key}>
            <a
              href={action.href}
              className="work-lift flex h-full min-h-11 items-center gap-2 rounded-xl bg-primary/10 px-3 py-3 text-sm font-semibold text-primary hover:bg-primary/15 [&_svg]:size-4"
            >
              <span aria-hidden="true">{navIcon(action.icon)}</span>
              {t(`admin.payrollOverview.action.${action.key}`)}
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );

const lawRows = (main: RunMoney): readonly { readonly key: string; readonly value: bigint }[] => [
  { key: 'employerShare', value: main.employerSocialSecurity },
  { key: 'employeeShare', value: main.employeeSocialSecurity },
  { key: 'incomeTax', value: main.incomeTax },
  ...(main.nationalContribution > 0n
    ? [{ key: 'nationalContribution', value: main.nationalContribution }]
    : []),
  ...(main.employerProvident > 0n
    ? [{ key: 'employerProvident', value: main.employerProvident }]
    : []),
];

/**
 * What the law takes in the chosen month, from the country pack's own deduction lines: the
 * company's and the employee's social security, and the income tax held back. Shown only when the
 * run has such lines (a Jordan pay group), and said to be final only once the run is finalized.
 */
export const StatutoryCard = ({
  t,
  language,
  current,
  chosen,
}: PayrollProps & {
  readonly language: Language;
  readonly current: RunWithMoney | undefined;
  readonly chosen: PayrollPeriodView | undefined;
}): ReactNode => {
  const main = current?.money?.find((m) => m.statutory);
  if (current === undefined || main === undefined) return null;
  return (
    <Card className="flex flex-col gap-3 rounded-2xl p-5">
      <div>
        <h2 className="font-display text-lg font-semibold">
          {fill(t('admin.payrollOverview.law'), { month: monthOf(chosen, language) })}
        </h2>
        <p className="text-xs text-muted-foreground">
          {t(
            current.run.status === 'finalized'
              ? 'admin.payrollOverview.lawFinal'
              : 'admin.payrollOverview.lawNotFinal',
          )}
        </p>
      </div>
      <ul className="flex flex-col text-sm">
        {lawRows(main).map((row) => (
          <li
            key={row.key}
            className="flex items-center justify-between gap-3 border-t border-border py-2.5"
          >
            <span>{t(`admin.payrollOverview.lawRow.${row.key}`)}</span>
            <span className="font-semibold tabular-nums">
              {money(main.currencyCode, row.value, main.exponent)}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
};
