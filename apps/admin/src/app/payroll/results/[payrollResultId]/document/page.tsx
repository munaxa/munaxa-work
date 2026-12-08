import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { loadPayslipDocument } from '../../../../../payroll/api';
import {
  directionOf,
  isLanguage,
  payrollTranslator,
  type Language,
} from '../../../../../payroll/locale';
import { PayslipDocument } from '../../../../../payroll/payslip-document';
import { PrintButton } from '../../../../../shell/print-button';

export const metadata: Metadata = { title: 'Payslip' };

interface PageProps {
  readonly params: Promise<{ readonly payrollResultId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A payroll result as the formal payslip (owner, 8 Dec 2026), to print or save as PDF from the
 * browser. Payroll decides who may read it (`payroll.read-result`, which needs the salary role).
 */
const PayslipDocumentPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { payrollResultId } = await params;
  const requested = (await searchParams)['lang'];
  const single = Array.isArray(requested) ? requested[0] : requested;
  const language: Language = isLanguage(single) ? single : 'en';
  const t = payrollTranslator(language);
  const document = UUID.test(payrollResultId)
    ? await loadPayslipDocument(payrollResultId)
    : undefined;
  if (document === undefined) notFound();

  return (
    <div dir={directionOf(language)} lang={language} className="space-y-4 p-4 sm:p-8">
      <div className="flex items-center justify-between gap-3" data-print-hide>
        <a
          href={`/payroll/results/${payrollResultId}?lang=${language}`}
          className="text-sm underline underline-offset-4"
        >
          {t('admin.payslipDocument.back')}
        </a>
        <PrintButton label={t('admin.payslipDocument.download')} />
      </div>
      <div data-printable>
        <PayslipDocument
          document={document}
          logoSrc="/payroll/company-logo"
          t={t}
          language={language}
        />
      </div>
    </div>
  );
};

export default PayslipDocumentPage;
