import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader } from '@munaxa/ui';

import { loadLoans } from '../../loans/api';
import { LoanFigures, LoanList } from '../../loans/loans-overview';
import { jobLookup, jobPeople } from '../../shell/choices';
import { FlashBanner, ReadOnlyNote } from '../../shell/form-kit';
import { directionOf } from '../../shell/locale';
import { Panel } from '../../shell/page-parts';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { holds } from '../../shell/session-profile';

export const metadata: Metadata = { title: 'Loans and advances' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/**
 * Loans and advances, laid out like Payroll (owner test, 14 Dec 2026): the heading with "Record a
 * loan or advance" at its end, the figures, then every loan in one table.
 */
const LoansPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/loans', searchParams);
  const { language, t, profile } = context;
  const page = Math.max(Number(context.parameter('page') ?? 0) || 0, 0);
  const [loans, people] = await Promise.all([loadLoans(page), jobPeople(language)]);
  const canRecord = holds(profile, 'loans.loan.manage');
  const record = canRecord ? (
    <a
      className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
      href={`/loans/new?lang=${language}`}
    >
      {t('admin.loans.record')}
    </a>
  ) : undefined;

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          title={t('admin.loans.title')}
          description={t('admin.loans.lead')}
          actions={record}
        />
        <FlashBanner flash={context.flash} language={language} />
        {loans.kind === 'ok' ? (
          <div className="flex flex-col gap-6">
            <LoanFigures t={t} loans={loans.value.items} />
            <Panel title={t('admin.loans.all')}>
              <LoanList
                t={t}
                language={language}
                loans={loans.value.items}
                jobs={jobLookup(people)}
              />
              {loans.value.total > (page + 1) * 50 ? (
                <a
                  className="text-sm font-semibold text-primary hover:underline"
                  href={`/loans?lang=${language}&page=${String(page + 1)}`}
                >
                  {t('admin.loans.more')}
                </a>
              ) : null}
            </Panel>
          </div>
        ) : (
          <ReadOnlyNote language={language} />
        )}
      </Page>
    </div>
  );
};

export default LoansPage;
