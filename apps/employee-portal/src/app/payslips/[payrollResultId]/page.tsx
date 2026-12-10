import type { ReactNode } from 'react';

import { PayslipDetail } from '../../../payroll/payslip-detail';
import type { OwnPayslipView } from '../../../payroll/views';
import type { MyProfile } from '../../../leave/views';
import { apiGet } from '../../../shell/api';
import { BASE_PATH } from '../../../shell/base-path';
import { Icon } from '../../../shell/icons';
import { otherThan, translator, type Language, type Translate } from '../../../shell/locale';
import { MeFrame, languageOf, type Parameters } from '../../../shell/me-page';
import { Empty, PageBanner, Panel } from '../../../shell/page-parts';
import { tabHref } from '../../../shell/portal-tabs';

interface PayslipPageProps {
  readonly params: Promise<{ readonly payrollResultId: string }>;
  readonly searchParams: Promise<Parameters>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pay, then My payslips, then this payslip's period. */
const Breadcrumb = ({
  period,
  t,
  language,
}: {
  readonly period: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <nav aria-label={t('ui.pay.breadcrumb')} className="text-sm text-muted-foreground">
    <ol className="flex flex-wrap items-center gap-2">
      <li>{t('portal.tabs.pay')}</li>
      <li aria-hidden="true">
        <Icon name="chevronEnd" size={14} className="rtl:-scale-x-100" />
      </li>
      <li>
        <a href={tabHref('pay', language)} className="hover:underline">
          {t('payslips.heading')}
        </a>
      </li>
      <li aria-hidden="true">
        <Icon name="chevronEnd" size={14} className="rtl:-scale-x-100" />
      </li>
      <li aria-current="page" className="font-semibold text-foreground">
        {period}
      </li>
    </ol>
  </nav>
);

/** The payslip's period and dates, with the button that saves it as a PDF. */
const PayslipBanner = ({
  payslip,
  id,
  t,
  language,
}: {
  readonly payslip: OwnPayslipView;
  readonly id: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <PageBanner
    icon="fileText"
    title={t('payslips.title', { period: payslip.periodCode })}
    lead={t('payslips.covers', {
      from: payslip.periodStart,
      to: payslip.periodEnd,
      paid: payslip.paymentDate,
    })}
    action={
      <a
        href={`${BASE_PATH}/payslips/${encodeURIComponent(id)}/print?lang=${language}`}
        className="me-button me-banner-action shadow-md"
        data-print-hide
      >
        <Icon name="download" size={18} />
        {t('payslipDocument.download')}
      </a>
    }
  />
);

/**
 * One of the reader's own payslips (owner mockup, 10 Dec 2026), in the same frame as every other
 * page. The API decides whose it is from the session; an identifier that is not the reader's own,
 * or not yet finalized, is simply not found.
 */
const PayslipPage = async ({ params, searchParams }: PayslipPageProps): Promise<ReactNode> => {
  const { payrollResultId } = await params;
  const language = languageOf(await searchParams);
  const t = translator(language);
  const valid = UUID.test(payrollResultId);
  const here = (lang: string): string =>
    `${BASE_PATH}/payslips/${encodeURIComponent(payrollResultId)}?lang=${lang}`;
  const [profile, outcome] = await Promise.all([
    apiGet<MyProfile>('/me/leave/profile'),
    valid
      ? apiGet<OwnPayslipView>(`/me/payroll/payslips/${payrollResultId}`)
      : Promise.resolve({ kind: 'missing' } as const),
  ]);
  const back = (
    <a href={tabHref('pay', language)} className="me-button me-button-outline self-start">
      <Icon name="arrowStart" size={16} className="rtl:-scale-x-100" />
      {t('ui.pay.back')}
    </a>
  );

  return (
    <MeFrame
      nav="pay"
      language={language}
      profile={profile}
      switchLanguageHref={here(otherThan(language))}
      returnTo={here(language)}
    >
      {() =>
        outcome.kind === 'ok' ? (
          <>
            <Breadcrumb period={outcome.value.periodCode} t={t} language={language} />
            <PayslipBanner payslip={outcome.value} id={payrollResultId} t={t} language={language} />
            <PayslipDetail payslip={outcome.value} t={t} language={language} />
            {back}
          </>
        ) : (
          <>
            <PageBanner icon="fileText" title={t('payslips.heading')} />
            <Panel title={t('payslips.heading')}>
              <Empty>
                {outcome.kind === 'missing'
                  ? t('payslips.notFound')
                  : t('portal.state.unavailable')}
              </Empty>
            </Panel>
            {back}
          </>
        )
      }
    </MeFrame>
  );
};

export default PayslipPage;
