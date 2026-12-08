import { Badge, Button, Card, EmptyState, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { withdrawClaim } from '../app/claim-actions';
import { BASE_PATH } from '../shell/base-path';
import { FileLinks } from '../shell/file-links';
import { named, type Language, type Translate } from '../shell/locale';
import type { ClaimView } from './views';

type Tone = 'default' | 'success' | 'warning' | 'danger' | 'muted';

const TONES: Readonly<Record<string, Tone>> = {
  approved: 'success',
  pending_approval: 'warning',
  rejected: 'danger',
  withdrawn: 'muted',
};

/** What was claimed: the hours of overtime, or the amount of an expense. */
export const claimed = (claim: ClaimView, t: Translate): string => {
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

/** The reader's own claims, with the one action open to them: taking back an undecided one. */
export const Claims = ({
  claims,
  t,
  language,
}: {
  readonly claims: readonly ClaimView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  // A claim the reader took back leaves the list, as a cancelled leave request does (7 Dec ask).
  const shown = claims.filter((claim) => claim.state !== 'withdrawn');

  if (shown.length === 0) {
    return (
      <Card className="p-4">
        <EmptyState title={t('claims.none')} />
      </Card>
    );
  }
  return (
    <Card className="overflow-x-auto p-0">
      <Table>
        <THead>
          <TR>
            <TH>{t('claims.typeHeading')}</TH>
            <TH>{t('claims.date')}</TH>
            <TH>{t('claims.claimedHeading')}</TH>
            <TH>{t('mine.stateHeading')}</TH>
            <TH>
              <span className="sr-only">{t('mine.withdraw')}</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {shown.map((claim) => (
            <ClaimRow key={claim.claimId} claim={claim} t={t} language={language} />
          ))}
        </TBody>
      </Table>
    </Card>
  );
};

const ClaimRow = ({
  claim,
  t,
  language,
}: {
  readonly claim: ClaimView;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <TR>
    <TD>
      {named(claim.typeName, language) ?? '—'}
      {claim.project === undefined ? null : (
        <p className="text-xs text-muted-foreground">{claim.project}</p>
      )}
    </TD>
    <TD>
      <time dateTime={claim.workDate}>{claim.workDate}</time>
    </TD>
    <TD>{claimed(claim, t)}</TD>
    <TD>
      <Badge tone={TONES[claim.state] ?? 'default'}>{t(`claims.state.${claim.state}`)}</Badge>
      {claim.awaiting === undefined ? null : (
        <p className="mt-1 text-xs text-muted-foreground">
          {t(`claims.awaiting.${claim.awaiting}`)}
        </p>
      )}
      {claim.decisions
        .filter((one) => one.comment !== undefined)
        .map((one) => (
          <p key={one.decidedAt} className="mt-1 max-w-xs text-xs text-muted-foreground">
            {t(`claims.comment.${one.step}`)} {one.comment}
          </p>
        ))}
      {claim.hasDocument ? (
        <div className="mt-1">
          <FileLinks
            className="block text-xs underline underline-offset-4"
            href={`${BASE_PATH}/claims/${encodeURIComponent(claim.claimId)}/document`}
            files={claim.documents}
            label={t('mine.openDocument')}
          />
        </div>
      ) : null}
    </TD>
    <TD>
      {claim.state === 'pending_approval' ? (
        <form action={withdrawClaim}>
          <input type="hidden" name="lang" value={language} />
          <input type="hidden" name="claimId" value={claim.claimId} />
          <input type="hidden" name="version" value={claim.version} />
          <Button type="submit" variant="outline" size="sm">
            {t('mine.withdraw')}
          </Button>
        </form>
      ) : null}
    </TD>
  </TR>
);
