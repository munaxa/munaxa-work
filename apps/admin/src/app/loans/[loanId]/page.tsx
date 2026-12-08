import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { loadLoan } from '../../../loans/api';
import { CancelLoanForm, LoanSchedule, LoanSummary } from '../../../loans/loan-detail';
import { employmentNames } from '../../../shell/choices';
import { ReadOnlyNote } from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Loan' };

interface PageProps {
  readonly params: Promise<{ readonly loanId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}

/** One loan: its terms, what payroll took, and the months still to come. */
const LoanPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { loanId } = await params;
  const context = await pageContext(`/loans/${encodeURIComponent(loanId)}`, searchParams);
  const { language, t, profile, back } = context;
  const [loan, names] = await Promise.all([loadLoan(loanId), employmentNames(language)]);

  return (
    <FormPage
      language={language}
      backHref={`/loans?lang=${language}`}
      backLabel={t('admin.loans.back')}
      title={t('admin.loans.one')}
      flash={context.flash}
    >
      {loan.kind === 'ok' ? (
        <>
          <LoanSummary
            t={t}
            language={language}
            loan={loan.value}
            name={names.get(loan.value.employmentId) ?? t('admin.loans.unknownEmployee')}
          />
          <LoanSchedule t={t} language={language} loan={loan.value} />
          {holds(profile, 'loans.loan.manage') ? (
            <CancelLoanForm t={t} loan={loan.value} back={back} />
          ) : null}
        </>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default LoanPage;
