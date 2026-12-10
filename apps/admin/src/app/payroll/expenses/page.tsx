import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { ClaimsPanel, loadClaims, MONEY_CLAIMS } from '../../../leave/claims-panel';
import { FlashBanner } from '../../../shell/form-kit';
import { directionOf } from '../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { PageHeading } from '../../../shell/page-parts';

export const metadata: Metadata = { title: 'Expense claims' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/**
 * Pay > Expense claims (owner, 10 Dec 2026: "claims i think under pay"): the reimbursement claims
 * people send, HR's decisions on them and the kinds of expense, moved here from Leave. Overtime and
 * work from home went to Attendance.
 */
const ExpenseClaimsPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/payroll/expenses', searchParams);
  const { language, t, profile, back } = context;
  const data = await loadClaims(profile, language);

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <PageHeading
        icon="clipboardCheck"
        title={t('admin.claims.expensesTitle')}
        lead={t('admin.claims.expensesLead')}
      />
      <FlashBanner flash={context.flash} language={language} />
      <ClaimsPanel {...{ t, language, back, profile, data }} kinds={MONEY_CLAIMS} />
    </div>
  );
};

export default ExpenseClaimsPage;
