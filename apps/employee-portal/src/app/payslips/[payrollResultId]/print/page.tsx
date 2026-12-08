import { Alert } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { apiGet } from '../../../../shell/api';
import { BASE_PATH } from '../../../../shell/base-path';
import { directionOf, isLanguage, translator, type Language } from '../../../../shell/locale';
import { PrintButton } from '../../../../shell/print-button';
import { PayslipDocument } from '../../../../payroll/payslip-document';
import type { PayslipDocumentView } from '../../../../payroll/views';

interface PrintPageProps {
  readonly params: Promise<{ readonly payrollResultId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One of the reader's own payslips as a formal document (owner, 8 Dec 2026), to download as PDF
 * from the browser's print dialog ("Save as PDF") or print. The API decides whose it is.
 */
const PayslipPrintPage = async ({ params, searchParams }: PrintPageProps): Promise<ReactNode> => {
  const { payrollResultId } = await params;
  const requested = (await searchParams)['lang'];
  const single = Array.isArray(requested) ? requested[0] : requested;
  const language: Language = isLanguage(single) ? single : 'en';
  const t = translator(language);
  const outcome = UUID.test(payrollResultId)
    ? await apiGet<PayslipDocumentView>(`/me/payroll/payslips/${payrollResultId}/document`)
    : ({ kind: 'missing' } as const);
  const back = `${BASE_PATH}/payslips/${encodeURIComponent(payrollResultId)}?lang=${language}`;

  return (
    <main lang={language} dir={directionOf(language)} className="mx-auto max-w-4xl p-4 sm:p-8">
      <div className="mb-4 flex items-center justify-between gap-3" data-print-hide>
        <a className="text-sm underline underline-offset-4" href={back}>
          {t('payslips.back')}
        </a>
        {outcome.kind === 'ok' ? <PrintButton label={t('payslipDocument.download')} /> : null}
      </div>
      {outcome.kind === 'ok' ? (
        <div data-printable>
          <PayslipDocument
            document={outcome.value}
            logoSrc={`${BASE_PATH}/pay/logo`}
            t={t}
            language={language}
          />
        </div>
      ) : (
        <Alert tone="warning" title={t('payslips.notFound')} />
      )}
    </main>
  );
};

export default PayslipPrintPage;
