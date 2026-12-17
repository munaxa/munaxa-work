import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Page, PageHeader, Stack } from '@munaxa/ui';

import { loadPayslip } from '../../../../payroll/api';
import {
  directionOf,
  isLanguage,
  payrollTranslator,
  type Language,
} from '../../../../payroll/locale';
import { Isolated } from '../../../../payroll/frame';
import { PrintButton } from '../../../../shell/print-button';
import {
  DeductionLinesSection,
  EarningsSection,
  PayslipReview,
  PayslipSummary,
  PayslipTotals,
} from '../../../../payroll/payslip';

/**
 * One employment's payroll result, opened.
 *
 * The screen this replaced showed `results.items[0]` — whichever result happened to be first in a
 * page — under a heading that said "Payslip data", so an operator could not look at anybody else's
 * and had nothing telling them whose they were looking at. This one is addressed by its own
 * identifier.
 *
 * **The route is flat rather than nested under a run, and that is deliberate.** `payroll.payslip` is
 * keyed on the result alone and `PayslipView` carries no run identifier, so a
 * `/payroll/runs/x/results/y` route would put a run in the address that nothing could confirm the
 * result belonged to. The period the payslip does publish — its code, its dates and its payment date
 * — is the context a reader of a payslip actually needs, and it comes from the read itself.
 *
 * **One read carries the whole page**: the period, the currency, the three frozen totals and both
 * line sets, returned together so a screen cannot show one line set from one state beside a total
 * from another.
 */

export const metadata: Metadata = { title: 'Payroll result' };

interface PageProps {
  readonly params: Promise<{ readonly payrollResultId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const PayrollResultPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { payrollResultId } = await params;
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = payrollTranslator(language);

  const payslip = await loadPayslip(payrollResultId);
  // The run this payslip was opened from (owner, 17 Dec 2026: no way back to the same run to go on
  // to the next person). Only an identifier-shaped value becomes a link.
  const fromRun = single(parameters['run']);
  const run = fromRun !== undefined && RUN_ID.test(fromRun) ? fromRun : undefined;

  // A result the API will not resolve — or will not show this caller the figures for — is a page
  // that cannot be rendered honestly, so it is not rendered.
  if (payslip === undefined) notFound();

  return (
    <div dir={directionOf(language)} lang={language} data-printable>
      <Page width="wide">
        <PageHeader
          above={
            <a
              href={
                run === undefined
                  ? `/payroll?lang=${language}`
                  : `/payroll/runs/${run}?lang=${language}#run-employees`
              }
              className="text-xs text-muted-foreground underline underline-offset-4"
              data-print-hide
            >
              {t(
                run === undefined
                  ? 'payroll.label.backToPayroll'
                  : 'admin.payrollRunPage.backToRun',
              )}
            </a>
          }
          title={
            <>
              {t('payroll.label.result')} <Isolated>{payslip.periodCode}</Isolated>
            </>
          }
          description={t('payroll.label.payslip')}
          actions={
            <span className="flex items-center gap-3" data-print-hide>
              <a
                href={`/payroll/results/${payrollResultId}/document?lang=${language}`}
                className="text-sm font-medium underline underline-offset-4"
              >
                {t('admin.payslipDocument.download')}
              </a>
              <PrintButton label={t('payroll.label.printPayslip')} />
            </span>
          }
        />

        <PayslipTotals t={t} payslip={payslip} />

        <PayslipReview t={t} deductions={payslip.deductions} earnings={payslip.earnings} />

        <PayslipSummary t={t} payslip={payslip} />

        <Stack gap={8}>
          <EarningsSection t={t} earnings={payslip.earnings} language={language} />
          <DeductionLinesSection t={t} deductions={payslip.deductions} />
        </Stack>
      </Page>
    </div>
  );
};

export default PayrollResultPage;
