import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import { TextAreaInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { Chip, STATE_SWATCH } from './claim-look';
import { decideClaim } from './claim-actions';
import type { ClaimView } from './claim-values';
import { FileLinks } from './file-links';
import { KIND_SWATCH } from './palette';

/**
 * Claims as tables (owner test, 17 Dec 2026: expense claims, overtime and work from home "should
 * be displayed better, as a table"): one row a claim, the employee first, Approve or Reject on the
 * rows waiting for HR with the comment for the employee in a small pop-up.
 */

interface Shared {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

/** `9000.000` as `9,000.000`: the digits as the API sent them, grouped by thousands. */
export const grouped = (amount: string): string => {
  const [whole = '', fraction] = amount.split('.');
  const sign = whole.startsWith('-') ? '-' : '';
  const digits = whole.replace('-', '').replace(/\B(?=(\d{3})+(?!\d))/gu, ',');
  return `${sign}${digits}${fraction === undefined ? '' : `.${fraction}`}`;
};

/** What was claimed: the time from and to, the money, or nothing for a day at home. */
const claimedOf = (t: Translate, claim: ClaimView): string => {
  if (claim.kind === 'remote_work') return '—';
  if (claim.kind === 'overtime') {
    return `${claim.startTime ?? ''}${t('admin.claims.to')}${claim.endTime ?? ''}`;
  }
  return `${claim.amount === undefined ? '' : grouped(claim.amount)} ${claim.currency ?? ''}`.trim();
};

const TH = 'px-3 py-2.5 text-start text-xs font-semibold text-muted-foreground';
const TD = 'px-3 py-2.5 align-top';

const Decide = ({ t, back, claim }: Shared & { readonly claim: ClaimView }): ReactNode => (
  <details className="relative">
    <summary className="inline-flex cursor-pointer list-none items-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
      {t('admin.claims.decide')}
    </summary>
    <form
      action={decideClaim}
      className="absolute end-0 z-10 mt-2 flex w-72 flex-col gap-2 rounded-xl border border-border bg-card p-3 shadow-lg"
    >
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="claimId" value={claim.claimId} />
      <input type="hidden" name="expectedVersion" value={String(claim.version)} />
      <TextAreaInput name="comment" label={t('admin.leaveDecision.comment')} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decision" value="approved" size="sm">
          {t('admin.leaveDecision.approve')}
        </Button>
        <Button type="submit" name="decision" value="rejected" variant="destructive" size="sm">
          {t('admin.leaveDecision.reject')}
        </Button>
      </div>
    </form>
  </details>
);

const KindCell = ({
  t,
  language,
  claim,
}: {
  readonly t: Shared['t'];
  readonly language: Shared['language'];
  readonly claim: ClaimView;
}): ReactNode => (
  <td className={TD}>
    <Chip className={`border ${KIND_SWATCH[claim.kind] ?? ''}`}>
      {claim.typeName?.[language] ?? claim.typeName?.en ?? t(`admin.claims.kind.${claim.kind}`)}
    </Chip>
    {claim.project === undefined ? null : (
      <div className="mt-1 text-xs text-muted-foreground">{claim.project}</div>
    )}
  </td>
);

const ApprovalsCell = ({
  t,
  claim,
  progress,
}: {
  readonly t: Shared['t'];
  readonly claim: ClaimView;
  readonly progress: string;
}): ReactNode => (
  <td className={`${TD} text-xs text-muted-foreground`}>
    {claim.approvalSteps.length === 0 ? '—' : `${t('admin.claims.approvals')} ${progress}`}
    {claim.note === undefined ? null : (
      <p className="mt-1 whitespace-pre-wrap text-foreground">{claim.note}</p>
    )}
  </td>
);

const DocumentCell = ({
  t,
  claim,
}: {
  readonly t: Shared['t'];
  readonly claim: ClaimView;
}): ReactNode => (
  <td className={TD}>
    {claim.hasDocument ? (
      <FileLinks
        className="font-semibold text-primary underline underline-offset-4"
        href={`/leave/claims/${claim.claimId}/document`}
        files={claim.documents}
        label={t('admin.claims.openDocument')}
      />
    ) : (
      '—'
    )}
  </td>
);

const Row = ({
  t,
  language,
  back,
  claim,
  who,
  progress,
  decide,
}: Shared & {
  readonly claim: ClaimView;
  readonly who: string;
  readonly progress: string;
  readonly decide: boolean;
}): ReactNode => (
  <tr className="border-t border-border">
    <td className={`${TD} font-semibold`}>{who}</td>
    <KindCell t={t} language={language} claim={claim} />
    <td className={`${TD} whitespace-nowrap`}>
      <bdi>{claim.workDate}</bdi>
    </td>
    <td className={`${TD} whitespace-nowrap font-semibold tabular-nums`}>
      <bdi>{claimedOf(t, claim)}</bdi>
    </td>
    <td className={TD}>
      <Chip className={STATE_SWATCH[claim.state] ?? 'bg-muted text-muted-foreground'}>
        {t(`admin.claims.state.${claim.state}`)}
      </Chip>
    </td>
    <ApprovalsCell t={t} claim={claim} progress={progress} />
    <DocumentCell t={t} claim={claim} />
    {decide ? (
      <td className={TD}>
        <Decide t={t} language={language} back={back} claim={claim} />
      </td>
    ) : null}
  </tr>
);

export const ClaimTable = ({
  claims,
  who,
  progress,
  decide,
  ...shared
}: Shared & {
  readonly claims: readonly ClaimView[];
  readonly who: (claim: ClaimView) => string;
  readonly progress: (claim: ClaimView) => string;
  readonly decide: boolean;
}): ReactNode => {
  const { t } = shared;
  const headings = [
    'employee',
    'type',
    'date',
    'claimed',
    'status',
    'steps',
    'document',
    ...(decide ? ['decision'] : []),
  ];
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading} className={TH}>
                {t(`admin.claims.column.${heading}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {claims.map((claim) => (
            <Row
              key={claim.claimId}
              {...shared}
              claim={claim}
              who={who(claim)}
              progress={progress(claim)}
              decide={decide}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};
