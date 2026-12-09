import type { ReactNode } from 'react';

import { holds, type SessionProfile } from '../shell/session-profile';
import type { PayrollProps } from './frame';
import type { Language } from './locale';

/**
 * Payroll's parts as coloured buttons on the page (owner pick 9 Dec 2026, the same pattern as
 * Attendance's 9 Dec buttons): Overview first, then runs, periods and set-up as views of this page
 * (`?view=`), and Loans and the pay reports, which have pages of their own. The menu keeps one
 * Payroll entry. A view is a link, so the address says what is shown and the back button works.
 */

export const PAY_VIEWS = ['overview', 'runs', 'periods', 'setup'] as const;
export type PayView = (typeof PAY_VIEWS)[number];

export const payViewOf = (requested: string | undefined): PayView =>
  PAY_VIEWS.find((view) => view === requested) ?? 'overview';

interface Button {
  readonly key: string;
  readonly href: string;
  readonly view?: PayView;
  readonly on: string;
  readonly off: string;
  readonly permission?: string;
}

const BUTTONS = (language: Language): readonly Button[] => [
  {
    key: 'overview',
    view: 'overview',
    href: `/payroll?view=overview&lang=${language}`,
    on: 'bg-primary text-primary-foreground',
    off: 'bg-primary/10 text-primary hover:bg-primary/15',
  },
  {
    key: 'runs',
    view: 'runs',
    href: `/payroll?view=runs&lang=${language}`,
    on: 'bg-rose-700 text-white',
    off: 'bg-rose-50 text-rose-900 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-100',
  },
  {
    key: 'periods',
    view: 'periods',
    href: `/payroll?view=periods&lang=${language}`,
    on: 'bg-sky-700 text-white',
    off: 'bg-sky-50 text-sky-900 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-100',
  },
  {
    key: 'loans',
    href: `/loans?lang=${language}`,
    permission: 'loans.loan.read',
    on: 'bg-teal-700 text-white',
    off: 'bg-teal-50 text-teal-900 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-100',
  },
  {
    key: 'reports',
    href: `/reports?lang=${language}#reports-pay`,
    permission: 'payroll.export',
    on: 'bg-violet-700 text-white',
    off: 'bg-violet-50 text-violet-900 hover:bg-violet-100 dark:bg-violet-950 dark:text-violet-100',
  },
  {
    key: 'setup',
    view: 'setup',
    href: `/payroll?view=setup&lang=${language}`,
    permission: 'payroll.manage',
    on: 'bg-slate-700 text-white',
    off: 'bg-slate-100 text-slate-900 hover:bg-slate-200 dark:bg-slate-900 dark:text-slate-100',
  },
];

const BUTTON =
  'inline-flex items-center rounded-xl px-4 py-2 text-sm font-semibold shadow-sm transition-colors';

export const PayViewButtons = ({
  t,
  language,
  current,
  profile,
}: PayrollProps & {
  readonly language: Language;
  readonly current: PayView;
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <nav aria-label={t('admin.payrollOverview.views')}>
    <ul className="flex flex-wrap gap-2">
      {BUTTONS(language)
        .filter(
          (button) =>
            button.permission === undefined ||
            profile === undefined ||
            holds(profile, button.permission),
        )
        .map((button) => (
          <li key={button.key}>
            <a
              href={button.href}
              aria-current={button.view === current ? 'page' : undefined}
              className={`${BUTTON} ${button.view === current ? button.on : button.off}`}
            >
              {t(`admin.payrollOverview.view.${button.key}`)}
            </a>
          </li>
        ))}
    </ul>
  </nav>
);
