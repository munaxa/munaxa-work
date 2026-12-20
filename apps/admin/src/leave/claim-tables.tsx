import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import { TextAreaInput } from '../shell/form-kit';
import { PanelCancel, SidePanel } from '../shell/side-panel';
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

/** What was claimed, shown above the decision. */
const ClaimFacts = ({
  t,
  language,
  claim,
  who,
}: Omit<Shared, 'back'> & { readonly claim: ClaimView; readonly who: string }): ReactNode => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
    <dt className="text-muted-foreground">{t('admin.claims.column.employee')}</dt>
    <dd className="font-semibold">{who}</dd>
    <dt className="text-muted-foreground">{t('admin.claims.column.type')}</dt>
    <dd>
      {claim.typeName?.[language] ?? claim.typeName?.en ?? t(`admin.claims.kind.${claim.kind}`)}
    </dd>
    <dt className="text-muted-foreground">{t('admin.claims.column.date')}</dt>
    <dd>
      <bdi>{claim.workDate}</bdi>
    </dd>
    <dt className="text-muted-foreground">{t('admin.claims.column.claimed')}</dt>
    <dd className="font-semibold tabular-nums">
      <bdi>{claimedOf(t, claim)}</bdi>
    </dd>
    {claim.note === undefined ? null : (
      <>
        <dt className="text-muted-foreground">{t('admin.claims.note')}</dt>
        <dd className="whitespace-pre-wrap">{claim.note}</dd>
      </>
    )}
  </dl>
);

/**
 * Approve and Reject on a row waiting for HR (owner test 20 Dec 2026: the squeezed "Approve or
 * reject" pop-up inside the table is gone). Each button opens a side panel with the claim, a
 * comment for the employee, and the one button that sends the decision.
 */
const DecidePanel = ({
  t,
  language,
  back,
  claim,
  who,
  decision,
}: Shared & {
  readonly claim: ClaimView;
  readonly who: string;
  readonly decision: 'approved' | 'rejected';
}): ReactNode => {
  const approve = decision === 'approved';
  return (
    <SidePanel
      label={t(approve ? 'admin.leaveDecision.approve' : 'admin.leaveDecision.reject')}
      title={t(approve ? 'admin.claims.approveTitle' : 'admin.claims.rejectTitle')}
      variant={approve ? 'default' : 'outline'}
      closeLabel={t('admin.confirmDelete.cancel')}
    >
      <ClaimFacts {...{ t, language, claim, who }} />
      <form action={decideClaim} className="flex flex-col gap-3">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="claimId" value={claim.claimId} />
        <input type="hidden" name="expectedVersion" value={String(claim.version)} />
        <input type="hidden" name="decision" value={decision} />
        <TextAreaInput name="comment" label={t('admin.leaveDecision.comment')} />
        <div className="flex flex-wrap justify-end gap-2">
          <PanelCancel label={t('admin.confirmDelete.cancel')} />
          <Button type="submit" size="sm" variant={approve ? 'default' : 'destructive'}>
            {t(approve ? 'admin.leaveDecision.approve' : 'admin.leaveDecision.reject')}
          </Button>
        </div>
      </form>
    </SidePanel>
  );
};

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
        <span className="flex flex-nowrap gap-2">
          <DecidePanel {...{ t, language, back, claim, who }} decision="approved" />
          <DecidePanel {...{ t, language, back, claim, who }} decision="rejected" />
        </span>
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
