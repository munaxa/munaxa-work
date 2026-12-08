import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Page, PageHeader } from '@munaxa/ui';

import { nameIn } from '../../../../employment/locale';
import { loadEmployment } from '../../../../employment/record-api';
import { certificateOf, certificateYears } from '../../../../payroll/tax-certificate';
import { CertificateDocument, YearPicker } from '../../../../payroll/tax-certificate-view';
import { companyToday } from '../../../../reports/dates';
import { loadPayHistory } from '../../../../reports/pay-history';
import { directionOf } from '../../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../../shell/page-context';

/**
 * One employee's yearly salaries and tax certificate (payroll item B4; Income Tax Instructions
 * No. 2 of 2019, Article 6(ج)). The figures are read through the same payroll reads as the tax
 * reports, so the API's pay permissions and the salary role decide whether there is anything to
 * show: without them the certificate is empty, never wrong.
 */

export const metadata: Metadata = { title: 'Salaries and tax certificate' };

interface PageProps {
  readonly params: Promise<{ readonly employmentId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}

const companyIn = (
  name: { readonly en?: string; readonly ar?: string } | undefined,
  language: string,
): string | undefined => (language === 'ar' ? (name?.ar ?? name?.en) : (name?.en ?? name?.ar));

const TaxCertificatePage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { employmentId } = await params;
  const path = `/employment/${encodeURIComponent(employmentId)}`;
  const context = await pageContext(`${path}/tax-certificate`, searchParams);
  const { language, t, profile } = context;
  const today = companyToday();
  const years = certificateYears(today);
  const asked = Number(context.parameter('year'));
  const year = years.includes(asked) ? asked : (years[1] ?? Number(today.slice(0, 4)));

  const employment = await loadEmployment(employmentId);
  if (employment === undefined) notFound();
  const history = await loadPayHistory({
    language,
    t,
    from: `${String(year)}-01-01`,
    to: `${String(year)}-12-31`,
    today,
  });

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page>
        <p className="text-sm" data-print-hide>
          <a className="underline underline-offset-4" href={`${path}?lang=${language}`}>
            {t('admin.statutory.back')}
          </a>
        </p>
        <PageHeader title={t('admin.taxCertificate.title')} />
        <YearPicker t={t} years={years} year={year} language={language} />
        <CertificateDocument
          t={t}
          company={companyIn(profile?.organizationName, language)}
          employee={nameIn(employment.personName, language) ?? employment.employmentNumber}
          number={employment.employmentNumber}
          year={year}
          certificate={certificateOf(history.paid, employmentId)}
          issuedOn={today}
          cut={history.cut}
        />
      </Page>
    </div>
  );
};

export default TaxCertificatePage;
