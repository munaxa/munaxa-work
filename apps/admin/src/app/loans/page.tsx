import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { loadLoans } from '../../loans/api';
import { LoanTable } from '../../loans/loan-table';
import { employmentNames } from '../../shell/choices';
import { ReadOnlyNote } from '../../shell/form-kit';
import { FormPage } from '../../shell/form-page';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { holds } from '../../shell/session-profile';

export const metadata: Metadata = { title: 'Loans and advances' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/**
 * Loans and salary advances (owner, 8 Dec 2026: "HR records loans, payroll deducts"). What was
 * repaid comes from finalized payroll runs, so what this page shows is what payroll took.
 */
const LoansPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/loans', searchParams);
  const { language, t, profile } = context;
  const page = Math.max(Number(context.parameter('page') ?? 0) || 0, 0);
  const [loans, names] = await Promise.all([loadLoans(page), employmentNames(language)]);

  return (
    <FormPage
      language={language}
      backHref={`/?lang=${language}`}
      backLabel={t('admin.loans.backHome')}
      title={t('admin.loans.title')}
      lead={t('admin.loans.lead')}
      flash={context.flash}
    >
      {holds(profile, 'loans.loan.manage') ? (
        <a
          className="inline-flex h-10 w-fit items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
          href={`/loans/new?lang=${language}`}
        >
          {t('admin.loans.record')}
        </a>
      ) : null}
      {loans.kind === 'ok' ? (
        <>
          <LoanTable t={t} language={language} loans={loans.value.items} names={names} />
          {loans.value.total > (page + 1) * 50 ? (
            <a
              className="text-sm underline underline-offset-4"
              href={`/loans?lang=${language}&page=${String(page + 1)}`}
            >
              {t('admin.loans.more')}
            </a>
          ) : null}
        </>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default LoansPage;
