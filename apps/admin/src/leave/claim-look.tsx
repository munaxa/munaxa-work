import type { ReactNode } from 'react';

import type { Translate } from '../shell/locale';

import type { ClaimView } from './claim-values';
import { StatBoard } from '../shell/stat-board';

/** How a claim's state and kind look on the Claims screen (owner ask 7 Dec 2026). */
export const STATE_SWATCH: Readonly<Record<string, string>> = {
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
  pending_approval: 'bg-amber-100 text-amber-900',
};

export const Chip = ({
  className,
  children,
}: {
  readonly className: string;
  readonly children: ReactNode;
}): ReactNode => (
  <span
    className={`inline-flex rounded-full border border-transparent px-2.5 py-0.5 text-xs font-semibold ${className}`}
  >
    {children}
  </span>
);

/**
 * The claims' figures (owner, 13 Dec 2026: approved design): one big card for what waits on HR and
 * four rectangles. On Expense claims the fourth is how many expense claims there are; where time
 * claims are shown (overtime lives in Attendance) it is the approved overtime hours.
 */
export const ClaimFigures = ({
  t,
  claims,
  kinds,
  queue,
}: {
  readonly t: Translate;
  readonly claims: readonly ClaimView[];
  /** The kinds of claim the page is about. */
  readonly kinds: readonly string[];
  /** Where the list of claims starts on the page, for the big card's button. */
  readonly queue?: string;
}): ReactNode => {
  const count = (keep: (claim: ClaimView) => boolean): number => claims.filter(keep).length;
  const money = kinds.includes('expense');
  const hours =
    claims
      .filter((claim) => claim.kind === 'overtime' && claim.state === 'approved')
      .reduce((sum, claim) => sum + (claim.minutes ?? 0), 0) / 60;
  return (
    <StatBoard
      lead={{
        key: 'hr',
        label: t('admin.claims.figures.hr'),
        value: count((claim) => claim.awaiting === 'hr'),
        ...(queue === undefined
          ? {}
          : { action: { label: t('admin.leaveFrame.reviewNow'), href: queue } }),
      }}
      figures={[
        {
          key: 'manager',
          label: t('admin.claims.figures.manager'),
          value: count((claim) => claim.awaiting === 'line_manager'),
        },
        {
          key: 'approved',
          label: t('admin.claims.figures.approved'),
          value: count((claim) => claim.state === 'approved'),
        },
        {
          key: 'rejected',
          label: t('admin.claims.figures.rejected'),
          value: count((claim) => claim.state === 'rejected'),
        },
        money
          ? {
              key: 'expenses',
              label: t('admin.claims.figures.expenses'),
              value: count((claim) => claim.kind === 'expense'),
            }
          : {
              key: 'overtimeHours',
              label: t('admin.claims.figures.overtimeHours'),
              value: String(Math.round(hours * 10) / 10),
            },
      ]}
    />
  );
};
