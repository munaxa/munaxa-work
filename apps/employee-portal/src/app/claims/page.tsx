import type { ReactNode } from 'react';

import { ClaimSections } from '../../claims/claim-sections';
import { mePage, type MeContext } from '../../shell/me-page';

/** Overtime and expenses: a form for each and the reader's own claims (ADR-0087). */
const ClaimsPage = ({ t, language }: MeContext): Promise<ReactNode> =>
  ClaimSections({ t, language });

export default mePage('claims', ClaimsPage);
