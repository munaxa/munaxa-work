import { Badge, Button, Card, EmptyState, Input } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { decideClaim } from '../app/actions';
import { BASE_PATH } from '../shell/base-path';
import { FileLinks } from '../shell/file-links';
import { named, type Language, type Translate } from '../shell/locale';
import type { ClaimView, EmploymentSummary } from './views';

/**
 * The team's overtime and expense claims (ADR-0087). One waiting on the manager carries the two
 * decisions; one waiting on HR says so; decided ones show where they ended.
 */
export const TeamClaims = ({
  claims,
  members,
  t,
  language,
}: {
  readonly claims: readonly ClaimView[];
  readonly members: readonly EmploymentSummary[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode =>
  claims.length === 0 ? (
    <Card className="p-4">
      <EmptyState title={t('claims.none')} />
    </Card>
  ) : (
    <div className="flex flex-col gap-3">
      {claims.map((claim) => (
        <Card
          key={claim.claimId}
          id={`claim-${claim.claimId}`}
          className="flex scroll-mt-4 flex-col gap-2 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>
              {named(
                members.find((one) => one.employmentId === claim.employmentId)?.name,
                language,
              ) ?? t('team.unknownPerson')}
            </strong>
            <Badge tone={claim.state === 'approved' ? 'success' : 'warning'}>
              {t(`claims.state.${claim.state}`)}
            </Badge>
          </div>
          <ClaimLine claim={claim} t={t} language={language} />
          <ClaimTurn claim={claim} t={t} language={language} />
        </Card>
      ))}
    </div>
  );

/** The hours of overtime, or the amount of an expense. */
const claimed = (claim: ClaimView, t: Translate): string => {
  // A day at home: nothing to count but the day (owner, 8 Dec 2026).
  if (claim.kind === 'remote_work') return t('claims.remote_work.heading');
  return claim.kind === 'overtime'
    ? t('claims.hoursFromTo', {
        from: claim.startTime ?? '',
        to: claim.endTime ?? '',
        hours: ((claim.minutes ?? 0) / 60).toFixed(2).replace(/\.?0+$/, ''),
      })
    : `${claim.amount ?? ''} ${claim.currency ?? ''}`;
};

const ClaimLine = ({
  claim,
  t,
  language,
}: {
  readonly claim: ClaimView;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <>
    <p className="text-sm">
      {named(claim.typeName, language) ?? '—'} ·{' '}
      <time dateTime={claim.workDate}>{claim.workDate}</time> · {claimed(claim, t)}
    </p>
    {claim.project === undefined ? null : (
      <p className="text-sm text-muted-foreground">
        {t('claims.project')}: {claim.project}
      </p>
    )}
    {claim.note === undefined ? null : (
      <p className="text-sm text-muted-foreground">{claim.note}</p>
    )}
    {claim.hasDocument ? (
      <FileLinks
        className="text-sm underline underline-offset-4"
        href={`${BASE_PATH}/claims/${encodeURIComponent(claim.claimId)}/document`}
        files={claim.documents}
        label={t('team.openDocument')}
      />
    ) : null}
  </>
);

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
      <p className="text-sm text-muted-foreground">
        {t('team.waitingFor', { step: t(`team.step.${claim.awaiting ?? 'hr'}`) })}
      </p>
    );
  }
  return (
    <form action={decideClaim} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <input type="hidden" name="lang" value={language} />
      <input type="hidden" name="claimId" value={claim.claimId} />
      <input type="hidden" name="version" value={claim.version} />
      <label className="flex flex-1 flex-col gap-1 text-sm">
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
