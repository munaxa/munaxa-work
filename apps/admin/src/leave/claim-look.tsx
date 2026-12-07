import type { ReactNode } from 'react';

import type { Translate } from '../shell/locale';

import type { ClaimView } from './claim-values';
import { Figure } from './palette';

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

/** Where the claims stand, at a glance: waiting, decided, and the overtime approved. */
export const ClaimFigures = ({
  t,
  claims,
}: {
  readonly t: Translate;
  readonly claims: readonly ClaimView[];
}): ReactNode => {
  const count = (keep: (claim: ClaimView) => boolean): string => String(claims.filter(keep).length);
  const hours =
    claims
      .filter((claim) => claim.kind === 'overtime' && claim.state === 'approved')
      .reduce((sum, claim) => sum + (claim.minutes ?? 0), 0) / 60;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <Figure
        tone="amber"
        label={t('admin.claims.figures.hr')}
        value={count((claim) => claim.awaiting === 'hr')}
      />
      <Figure
        tone="sky"
        label={t('admin.claims.figures.manager')}
        value={count((claim) => claim.awaiting === 'line_manager')}
      />
      <Figure
        tone="emerald"
        label={t('admin.claims.figures.approved')}
        value={count((claim) => claim.state === 'approved')}
      />
      <Figure
        tone="rose"
        label={t('admin.claims.figures.rejected')}
        value={count((claim) => claim.state === 'rejected')}
      />
      <Figure
        tone="violet"
        label={t('admin.claims.figures.overtimeHours')}
        value={String(Math.round(hours * 10) / 10)}
      />
      <Figure
        tone="teal"
        label={t('admin.claims.figures.expenses')}
        value={count((claim) => claim.kind === 'expense')}
      />
    </div>
  );
};
