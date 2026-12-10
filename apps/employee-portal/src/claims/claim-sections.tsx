import type { ReactNode } from 'react';

import { apiGet } from '../shell/api';
import type { Language, Translate } from '../shell/locale';
import { Panel } from '../shell/page-parts';
import { ClaimForm } from './claim-forms';
import { Claims } from './claims';
import type { ClaimTypeView, ClaimView } from './views';

/**
 * Overtime and reimbursement beside leave (owner ask, 2 Dec 2026; ADR-0087), laid out as the
 * owner's mockup of 10 Dec 2026: the two claim forms side by side, then work from home and the
 * reader's own claims. Hidden for a role the API does not let claim, rather than an error.
 */
export const ClaimSections = async ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): Promise<ReactNode> => {
  const [types, claims] = await Promise.all([
    apiGet<readonly ClaimTypeView[]>('/me/leave/claim-types'),
    apiGet<readonly ClaimView[]>('/me/leave/claims'),
  ]);

  if (types.kind === 'forbidden') return null;

  const offered = types.kind === 'ok' ? types.value : [];

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Panel id="overtime" icon="clock" title={t('ui.claims.overtime')}>
        <ClaimForm kind="overtime" types={offered} t={t} language={language} />
      </Panel>
      <Panel id="reimbursement" icon="coins" title={t('ui.claims.expense')}>
        <ClaimForm kind="expense" types={offered} t={t} language={language} />
      </Panel>
      <Panel id="work-from-home" icon="laptop" title={t('claims.remote_work.heading')}>
        <ClaimForm kind="remote_work" types={offered} t={t} language={language} />
      </Panel>
      <Panel id="my-claims" icon="fileText" title={t('claims.heading')}>
        <Claims claims={claims.kind === 'ok' ? claims.value : []} t={t} language={language} />
      </Panel>
    </div>
  );
};
