import { Alert, Page, Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { apiGet, signInUrl } from '../../../shell/api';
import { AccessState } from '../../../shell/access-state';
import { BASE_PATH } from '../../../shell/base-path';
import { directionOf, isLanguage, translator, type Language } from '../../../shell/locale';
import { PortalHeader } from '../../../shell/portal-header';
import { PayslipDetail } from '../../../payroll/payslip-detail';
import type { OwnPayslipView } from '../../../payroll/views';

interface PayslipPageProps {
  readonly params: Promise<{ readonly payrollResultId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One of the reader's own payslips. The API decides whose it is from the session; an identifier
 * that is not the reader's own, or not yet finalized, is simply not found.
 */
/** The formal payslip to save as PDF or print (owner, 8 Dec 2026). */
const DownloadLink = ({
  id,
  language,
  t,
}: {
  readonly id: string;
  readonly language: Language;
  readonly t: (key: string) => string;
}): ReactNode => (
  <a
    className="text-sm font-medium underline underline-offset-4"
    href={`${BASE_PATH}/payslips/${encodeURIComponent(id)}/print?lang=${language}`}
  >
    {t('payslipDocument.download')}
  </a>
);

const PayslipPage = async ({ params, searchParams }: PayslipPageProps): Promise<ReactNode> => {
  const { payrollResultId } = await params;
  const requested = (await searchParams)['lang'];
  const single = Array.isArray(requested) ? requested[0] : requested;
  const language: Language = isLanguage(single) ? single : 'en';
  const t = translator(language);
  const outcome = UUID.test(payrollResultId)
    ? await apiGet<OwnPayslipView>(`/me/payroll/payslips/${payrollResultId}`)
    : ({ kind: 'missing' } as const);
  const back = (
    <a className="text-sm underline underline-offset-4" href={`${BASE_PATH}/pay?lang=${language}`}>
      {t('payslips.back')}
    </a>
  );

  return (
    <main lang={language} dir={directionOf(language)} className="mx-auto max-w-4xl p-4 sm:p-8">
      <Page gap={6}>
        <PortalHeader
          t={t}
          language={language}
          basePath={BASE_PATH}
          signedIn={outcome.kind !== 'unauthenticated'}
        />
        {outcome.kind === 'ok' ? (
          <Section
            title={t('payslips.title', { period: outcome.value.periodCode })}
            actions={
              <span className="flex items-center gap-3" data-print-hide>
                <DownloadLink id={payrollResultId} language={language} t={t} />
                {back}
              </span>
            }
          >
            <PayslipDetail payslip={outcome.value} t={t} language={language} />
          </Section>
        ) : outcome.kind === 'missing' ? (
          <Section title={t('payslips.heading')} actions={back}>
            <Alert tone="warning" title={t('payslips.notFound')} />
          </Section>
        ) : (
          <AccessState
            problem={
              outcome.kind === 'unauthenticated' ||
              outcome.kind === 'no-membership' ||
              outcome.kind === 'forbidden'
                ? outcome.kind
                : 'unavailable'
            }
            t={t}
            signInUrl={signInUrl()}
            returnTo={`${BASE_PATH}/payslips/${encodeURIComponent(payrollResultId)}?lang=${language}`}
          />
        )}
      </Page>
    </main>
  );
};

export default PayslipPage;
