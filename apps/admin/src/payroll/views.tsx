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
    on: 'border-primary text-primary',
    off: 'border-transparent text-muted-foreground hover:text-foreground',
  },
  {
    key: 'runs',
    view: 'runs',
    href: `/payroll?view=runs&lang=${language}`,
    on: 'border-primary text-primary',
    off: 'border-transparent text-muted-foreground hover:text-foreground',
  },
  {
    key: 'periods',
    view: 'periods',
    href: `/payroll?view=periods&lang=${language}`,
    on: 'border-primary text-primary',
    off: 'border-transparent text-muted-foreground hover:text-foreground',
  },
];

/**
 * Owner, 13 Dec 2026: only Overview, Pay runs and Pay periods are tabs here. Loans and advances
 * have their own menu entry, payroll reports are in Company › Reports, and Pay setup is
 * Settings › Pay. Drawn as one row of underlined tabs, one colour.
 */
const BUTTON =
  'inline-flex items-center border-b-2 px-1 pb-2.5 text-[15px] font-semibold transition-colors';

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
    <ul className="flex flex-wrap gap-6 border-b border-border">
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
