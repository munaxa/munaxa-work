import type { ReactNode } from 'react';

import { ClaimSections } from '../../claims/claim-sections';
import { mePage, type MeContext } from '../../shell/me-page';
import { PageBanner } from '../../shell/page-parts';

/** Overtime and expenses (owner mockup, 10 Dec 2026): a form for each and the reader's own claims. */
const ClaimsPage = async ({ t, language }: MeContext): Promise<ReactNode> => (
  <>
    <PageBanner icon="coins" title={t('portal.tabs.claims')} lead={t('ui.claims.lead')} />
    {await ClaimSections({ t, language })}
  </>
);

export default mePage('claims', ClaimsPage);
