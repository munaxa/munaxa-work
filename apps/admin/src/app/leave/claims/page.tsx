import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { ClaimQueue, ClaimTypeForm, ClaimTypes } from '../../../leave/claims';
import type { ClaimTypeView, ClaimView } from '../../../leave/claim-values';
import { apiRead } from '../../../shell/api-request';
import { employmentNames } from '../../../shell/choices';
import { FlashBanner } from '../../../shell/form-kit';
import { directionOf } from '../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Overtime and reimbursement' };

/**
 * Overtime and reimbursement claims for HR (owner ask, 2 Dec 2026; ADR-0087): the HR officer's
 * queue and the claim types. Approval only: an approved claim is paid by hand.
 */
interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const ClaimsPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/leave/claims', searchParams);
  const { language, t, profile, back } = context;
  const canRead = holds(profile, 'leave.read');
  const canManage = holds(profile, 'leave.policy.manage');
  const [claims, types, names] = await Promise.all([
    canRead ? apiRead<readonly ClaimView[]>('/leave/claims') : Promise.resolve(undefined),
    apiRead<readonly ClaimTypeView[]>('/leave/claim-types'),
    canRead ? employmentNames(language) : Promise.resolve(new Map<string, string>()),
  ]);
  const shared = { t, language, back };

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-3xl flex-col gap-6 p-8"
    >
      <header className="flex flex-col gap-1">
        <a className="text-sm underline underline-offset-4" href={`/leave?lang=${language}`}>
          {t('admin.leaveSetup.back')}
        </a>
        <h1 className="text-2xl font-semibold">{t('admin.claims.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('admin.claims.lead')}</p>
      </header>

      <FlashBanner flash={context.flash} language={language} />

      {canRead ? (
        <ClaimQueue
          {...shared}
          claims={claims ?? []}
          names={names}
          canDecide={holds(profile, 'leave.approve')}
        />
      ) : null}
      <ClaimTypes {...shared} types={types ?? []} canManage={canManage} />
      {canManage ? <ClaimTypeForm {...shared} /> : null}
    </div>
  );
};

export default ClaimsPage;
