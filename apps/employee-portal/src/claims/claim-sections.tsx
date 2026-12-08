import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { apiGet } from '../shell/api';
import type { Language, Translate } from '../shell/locale';
import { ClaimForm } from './claim-forms';
import { Claims } from './claims';
import type { ClaimTypeView, ClaimView } from './views';

/**
 * Overtime and reimbursement beside leave (owner ask, 2 Dec 2026; ADR-0087): a form for each and
 * the reader's own claims. Hidden for a role the API does not let claim, rather than an error.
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
    <>
      <div id="overtime" className="scroll-mt-4">
        <Section title={t('claims.overtime.heading')}>
          <ClaimForm kind="overtime" types={offered} t={t} language={language} />
        </Section>
      </div>
      <div id="reimbursement" className="scroll-mt-4">
        <Section title={t('claims.expense.heading')}>
          <ClaimForm kind="expense" types={offered} t={t} language={language} />
        </Section>
      </div>
      <div id="work-from-home" className="scroll-mt-4">
        <Section title={t('claims.remote_work.heading')}>
          <ClaimForm kind="remote_work" types={offered} t={t} language={language} />
        </Section>
      </div>
      <div id="my-claims" className="scroll-mt-4">
        <Section title={t('claims.heading')}>
          <Claims claims={claims.kind === 'ok' ? claims.value : []} t={t} language={language} />
        </Section>
      </div>
    </>
  );
};
