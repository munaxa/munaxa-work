import type { ReactNode } from 'react';

import { Empty, Panel } from '../shell/page-parts';
import { TeamClaims } from './claims';
import { TeamRequests, type Lookups } from './requests';
import type { ClaimView, LeaveRequestView } from './views';

/** Waiting items drawn at first; the rest are behind "Show all" (speed audit, item 9). */
export const WAITING_SHOWN = 10;

/** The waiting items, each with its two decisions, and the "Show all" link when some are left out. */
const WaitingList = ({
  leave,
  claims,
  oneMember,
  lookups,
  more,
}: {
  readonly leave: readonly LeaveRequestView[];
  readonly claims: readonly ClaimView[];
  readonly oneMember: boolean;
  readonly lookups: Lookups;
  readonly more: { readonly href: string; readonly label: string } | undefined;
}): ReactNode => (
  <div className="flex flex-col gap-2">
    <TeamRequests
      requests={leave}
      decidable
      showPerson={!oneMember}
      empty={null}
      lookups={lookups}
    />
    <TeamClaims
      claims={claims}
      members={lookups.members}
      showPerson={!oneMember}
      empty={null}
      t={lookups.t}
      language={lookups.language}
    />
    {more === undefined ? null : (
      <a href={more.href} className="me-button me-button-outline h-10 self-start">
        {more.label}
      </a>
    )}
  </div>
);

/** What waits for this manager's decision, with its count, each with the two decisions. */
export const WaitingPanel = ({
  leave,
  claims,
  oneMember,
  lookups,
  all,
  toggleHref,
}: {
  readonly leave: readonly LeaveRequestView[];
  readonly claims: readonly ClaimView[];
  readonly oneMember: boolean;
  readonly lookups: Lookups;
  /** Every waiting item rather than the first few. */
  readonly all: boolean;
  /** Where "Show all" (or "Show fewer") goes. */
  readonly toggleHref: string;
}): ReactNode => {
  const { t } = lookups;
  const waiting = leave.length + claims.length;
  const shownLeave = all ? leave : leave.slice(0, WAITING_SHOWN);
  const shownClaims = all
    ? claims
    : claims.slice(0, Math.max(0, WAITING_SHOWN - shownLeave.length));
  const cut = waiting > WAITING_SHOWN;
  const toggleLabel = all ? t('ui.team.showFewer') : t('ui.team.showAll', { count: `${waiting}` });

  return (
    <Panel
      id="waiting"
      icon="hourglass"
      title={t('team.pending')}
      actions={
        <span
          className="me-chip-count inline-flex min-w-9 items-center justify-center rounded-full px-3 py-1 text-lg font-bold"
          aria-label={t('ui.team.waitingCount', { count: `${waiting}` })}
        >
          {waiting}
        </span>
      }
    >
      <p className="-mt-2 text-sm text-muted-foreground">
        {oneMember ? t('ui.team.waitingLead') : t('ui.team.waitingLeadTeam')}
      </p>
      {waiting === 0 ? (
        <Empty icon="listChecks">{t('team.noPending')}</Empty>
      ) : (
        <WaitingList
          leave={shownLeave}
          claims={shownClaims}
          oneMember={oneMember}
          lookups={lookups}
          more={cut ? { href: toggleHref, label: toggleLabel } : undefined}
        />
      )}
    </Panel>
  );
};
