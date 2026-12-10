import { Button, Input } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { decideClaim } from '../app/actions';
import { BASE_PATH } from '../shell/base-path';
import { FileLinks } from '../shell/file-links';
import type { IconName } from '../shell/icons';
import { named, type Language, type Translate } from '../shell/locale';
import { StatusPill, type Status } from '../shell/page-parts';
import { moneyText } from './money';
import { RowSummary } from './row-summary';
import type { ClaimView, EmploymentSummary } from './views';

const STATUS: Readonly<Record<string, Status>> = {
  approved: 'success',
  pending_approval: 'warning',
  rejected: 'danger',
  withdrawn: 'muted',
};

const ICONS: Readonly<Record<string, IconName>> = {
  overtime: 'timer',
  remote_work: 'laptop',
};

/**
 * The team's overtime and expense claims (ADR-0087), one row each (redesign after the owner's
 * mockups, 10 Dec 2026): the claim's type, its day, the amount or hours, where it stands, and its
 * details on opening. One waiting on this manager carries the two decisions; one waiting on HR
 * says so.
 */
export const TeamClaims = ({
  claims,
  members,
  showPerson,
  empty,
  t,
  language,
}: {
  readonly claims: readonly ClaimView[];
  readonly members: readonly EmploymentSummary[];
  /** Whether to name the employee on each row: the whole team is shown, not one person. */
  readonly showPerson: boolean;
  readonly empty: ReactNode;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode =>
  claims.length === 0 ? (
    empty
  ) : (
    <ul className="flex flex-col gap-2">
      {claims.map((claim) => (
        <li
          key={claim.claimId}
          id={`claim-${claim.claimId}`}
          className="scroll-mt-24 rounded-2xl border border-border bg-card"
        >
          <ClaimRow
            claim={claim}
            person={
              showPerson
                ? (named(
                    members.find((one) => one.employmentId === claim.employmentId)?.name,
                    language,
                  ) ?? t('team.unknownPerson'))
                : undefined
            }
            t={t}
            language={language}
          />
        </li>
      ))}
    </ul>
  );

/** The hours of overtime, or the amount of an expense. */
const claimed = (claim: ClaimView): string =>
  claim.kind === 'overtime' || claim.kind === 'remote_work'
    ? '—'
    : moneyText(claim.amount, claim.currency);

const when = (claim: ClaimView, t: Translate): string =>
  claim.kind === 'overtime'
    ? `${claim.workDate} · ${t('claims.hoursFromTo', {
        from: claim.startTime ?? '',
        to: claim.endTime ?? '',
        hours: ((claim.minutes ?? 0) / 60).toFixed(2).replace(/\.?0+$/, ''),
      })}`
    : claim.workDate;

const ClaimRow = ({
  claim,
  person,
  t,
  language,
}: {
  readonly claim: ClaimView;
  readonly person: string | undefined;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const decidable = claim.state === 'pending_approval' && claim.awaiting === 'line_manager';
  const status = (
    <StatusPill status={STATUS[claim.state] ?? 'muted'}>
      {t(`claims.state.${claim.state}`)}
    </StatusPill>
  );

  return (
    <details className="group/row" open={decidable}>
      <RowSummary
        icon={ICONS[claim.kind] ?? 'wallet'}
        tone="rose"
        person={person}
        title={
          claim.kind === 'remote_work'
            ? t('claims.remote_work.heading')
            : (named(claim.typeName, language) ?? '—')
        }
        when={when(claim, t)}
        figure={claimed(claim)}
        status={status}
        detailsLabel={t('ui.team.details')}
      />
      <div className="flex flex-col gap-3 border-t border-border p-3 text-sm">
        <p className="font-semibold md:hidden" dir="ltr">
          {claimed(claim)}
        </p>
        {claim.project === undefined ? null : (
          <p>
            <span className="font-semibold">{t('claims.project')}:</span> {claim.project}
          </p>
        )}
        {claim.note === undefined ? null : (
          <p className="rounded-lg bg-muted px-3 py-2">{claim.note}</p>
        )}
        {claim.hasDocument ? (
          <FileLinks
            className="underline underline-offset-4"
            href={`${BASE_PATH}/claims/${encodeURIComponent(claim.claimId)}/document`}
            files={claim.documents}
            label={t('team.openDocument')}
          />
        ) : null}
        <ClaimTurn claim={claim} t={t} language={language} />
      </div>
    </details>
  );
};

const ClaimTurn = ({
  claim,
  t,
  language,
}: {
  readonly claim: ClaimView;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  if (claim.state !== 'pending_approval') return null;
  if (claim.awaiting !== 'line_manager') {
    return (
      <p className="text-muted-foreground">
        {t('team.waitingFor', { step: t(`team.step.${claim.awaiting ?? 'hr'}`) })}
      </p>
    );
  }
  return (
    <form action={decideClaim} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <input type="hidden" name="lang" value={language} />
      <input type="hidden" name="claimId" value={claim.claimId} />
      <input type="hidden" name="version" value={claim.version} />
      <label className="flex flex-1 flex-col gap-1">
        {t('team.comment')}
        <Input name="comment" maxLength={1024} />
      </label>
      <div className="flex gap-2">
        <Button type="submit" name="decision" value="approved">
          {t('team.approve')}
        </Button>
        <Button type="submit" name="decision" value="rejected" variant="outline">
          {t('team.reject')}
        </Button>
      </div>
    </form>
  );
};
