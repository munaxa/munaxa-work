import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { ClaimsPanel, loadClaims, MONEY_CLAIMS, TIME_CLAIMS } from '../../../leave/claims-panel';
import { holds } from '../../../shell/session-profile';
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
  const { language, t, profile, back, parameter } = context;
  const data = await loadClaims(profile, language);
  // Settings › Claim types (owner, 13 Dec 2026): every kind's claim types in one place.
  const settings = parameter('view') === 'types';
  const typesHref = `/payroll/expenses?view=types&lang=${language}`;

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <PageHeading
        icon={settings ? 'layers' : 'clipboardCheck'}
        title={settings ? t('admin.claims.typesTitle') : t('admin.claims.expensesTitle')}
        lead={settings ? t('admin.claims.typesLead') : t('admin.claims.expensesLead')}
        {...(settings || !holds(profile, 'leave.policy.manage')
          ? {}
          : {
              actions: (
                <a
                  href={typesHref}
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-muted"
                >
                  <span aria-hidden="true">⚙</span> {t('admin.claims.typesButton')}
                </a>
              ),
            })}
      />
      <FlashBanner flash={context.flash} language={language} />
      {settings ? (
        <ClaimsPanel
          {...{ t, language, back, profile, data }}
          kinds={[...MONEY_CLAIMS, ...TIME_CLAIMS]}
          show="types"
        />
      ) : (
        <ClaimsPanel {...{ t, language, back, profile, data }} kinds={MONEY_CLAIMS} show="work" />
      )}
    </div>
  );
};

export default ExpenseClaimsPage;
