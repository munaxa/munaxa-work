import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { CompensationDashboardView } from '@work/compensation/contracts';

import { CardHeading } from '../home/today';
import type { Translate } from '../shell/locale';
import { navIcon } from '../shell/nav-icons';
import { holds, type SessionProfile } from '../shell/session-profile';
import { StatBoard } from '../shell/stat-board';

/**
 * Compensation laid out like Payroll (owner test, 14 Dec 2026: "redesign the whole page and its
 * links to be like payroll"): an Overview of figures and shortcuts, and the rest split into views
 * under one row of links instead of one long page.
 */

export const PAY_VIEWS = ['overview', 'salaries', 'one-time', 'adjustments', 'setup'] as const;
export type CompensationView = (typeof PAY_VIEWS)[number];

export const compensationViewOf = (requested: string | undefined): CompensationView =>
  PAY_VIEWS.find((view) => view === requested) ?? 'overview';

export const viewHref = (language: string, view: CompensationView): string =>
  `/compensation?view=${view}&lang=${language}`;

const BUTTON =
  'inline-flex items-center border-b-2 px-1 pb-2.5 text-[15px] font-semibold transition-colors';

/** The row of links under the heading, as on Payroll. */
export const CompensationViewButtons = ({
  t,
  language,
  current,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly current: CompensationView;
}): ReactNode => (
  <nav aria-label={t('admin.compensationView.views')}>
    <ul className="flex flex-wrap gap-6 border-b border-border">
      {PAY_VIEWS.map((view) => (
        <li key={view}>
          <a
            href={viewHref(language, view)}
            aria-current={view === current ? 'page' : undefined}
            className={`${BUTTON} ${
              view === current
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {t(`admin.compensationView.view.${view}`)}
          </a>
        </li>
      ))}
    </ul>
  </nav>
);

/** The Overview's figures: what waits for approval on the big card, four counts beside it. */
export const CompensationFigures = ({
  t,
  language,
  dashboard,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly dashboard: CompensationDashboardView | undefined;
}): ReactNode => (
  <StatBoard
    lead={{
      key: 'awaiting',
      label: t('admin.compensationView.awaiting'),
      value: dashboard?.awaitingApproval,
      action: {
        label: t('admin.compensationView.review'),
        href: viewHref(language, 'salaries'),
      },
    }}
    figures={[
      {
        key: 'thisMonth',
        label: t('admin.compensationView.thisMonth'),
        value: dashboard?.approvedChangesThisMonth,
      },
      {
        key: 'future',
        label: t('admin.compensationView.future'),
        value: dashboard?.futureDatedChanges,
      },
      {
        key: 'without',
        label: t('admin.compensationView.without'),
        value: dashboard?.employmentsWithoutCompensation,
        href: viewHref(language, 'salaries'),
      },
      {
        key: 'components',
        label: t('admin.compensationView.components'),
        value: dashboard?.componentsConfigured,
        href: viewHref(language, 'setup'),
      },
    ]}
  />
);

interface Shortcut {
  readonly key: string;
  readonly href: string;
  readonly icon: string;
  readonly permission: string;
}

const shortcuts = (language: string): readonly Shortcut[] => [
  {
    key: 'salary',
    href: viewHref(language, 'salaries'),
    icon: 'compensation',
    permission: 'compensation.manage',
  },
  {
    key: 'bonus',
    href: `/compensation/bonus?lang=${language}`,
    icon: 'plus',
    permission: 'compensation.manage',
  },
  {
    key: 'allowance',
    href: viewHref(language, 'setup'),
    icon: 'settings',
    permission: 'compensation.component.manage',
  },
  {
    key: 'imports',
    href: viewHref(language, 'setup'),
    icon: 'documents',
    permission: 'compensation.manage',
  },
];

/** Shortcuts to work that has its own place, each only for a person who may do it. */
export const CompensationShortcuts = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const shown = shortcuts(language).filter((one) => holds(profile, one.permission));
  return shown.length === 0 ? null : (
    <Card className="flex flex-col gap-4 rounded-2xl p-5">
      <CardHeading title={t('admin.compensationView.quick')} />
      <ul className="grid gap-2.5 sm:grid-cols-2">
        {shown.map((one) => (
          <li key={one.key}>
            <a
              href={one.href}
              className="work-lift flex h-full min-h-11 items-center gap-2 rounded-xl bg-primary/10 px-3 py-3 text-sm font-semibold text-primary hover:bg-primary/15 [&_svg]:size-4"
            >
              <span aria-hidden="true">{navIcon(one.icon)}</span>
              {t(`admin.compensationView.action.${one.key}`)}
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
};
