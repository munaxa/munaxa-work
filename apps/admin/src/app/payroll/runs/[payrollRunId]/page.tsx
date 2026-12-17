import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Page, PageHeader, Stack } from '@munaxa/ui';

import { loadRun, loadRunDetail, loadRunNames } from '../../../../payroll/api';
import {
  directionOf,
  isLanguage,
  payrollTranslator,
  type Language,
} from '../../../../payroll/locale';
import { ExceptionsSection, RunCounts, RunSummary } from '../../../../payroll/run';
import { count } from '../../../../payroll/exact';
import {
  RunBody,
  RunMenu,
  RunTitle,
  RunTop,
  runLead,
  runTabOf,
  type RunTab,
} from '../../../../payroll/run-page';
import { ResultsSection } from '../../../../payroll/results';
import { ReviewSection } from '../../../../payroll/review';
import { RunActions } from '../../../../payroll/controls';
import { FlashBanner } from '../../../../shell/form-kit';
import { readFlash } from '../../../../shell/form-result';
import { currentProfile, holds } from '../../../../shell/session-profile';
import { employmentNames } from '../../../../shell/choices';
import {
  AccountingSection,
  AdjustmentsSection,
  ApprovalsSection,
  PaymentsSection,
  ReconciliationSection,
} from '../../../../payroll/outputs';

/**
 * One payroll run, opened.
 *
 * Until this route existed the product could show a payroll run only by rendering the first row of
 * a page as though it were the run — there was no way to open the second, and therefore no way to
 * look at the payroll somebody was actually asking about. A run whose row does not open is a report.
 *
 * **The run is the subject.** Its number and its status are the heading; the four counts it reports
 * about itself are directly under it.
 *
 * **Seven reads, four permissions, four different refusals.** `payroll.read` answers the run, its
 * exceptions, its adjustments, its approval chain and its reconciliation; `payroll.read-result`
 * answers the figures; `payroll.accounting` answers the journal; `payroll.payment` answers the
 * instructions. Each section says which of those happened to it.
 *
 * **`?lang=` switches language and direction together**, as everywhere else.
 */

export const metadata: Metadata = { title: 'Payroll run' };

interface PageProps {
  readonly params: Promise<{ readonly payrollRunId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const PayrollRunPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { payrollRunId } = await params;
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = payrollTranslator(language);

  const run = await loadRun(payrollRunId);

  // Asked first and on its own: an identifier the API will not resolve is a 404, not a page of
  // refusals about a payroll that may not exist.
  if (run === undefined) notFound();

  const [detail, profile, flash, names, runNames] = await Promise.all([
    loadRunDetail(run),
    currentProfile(),
    readFlash(single(parameters['r'])),
    employmentNames(language),
    loadRunNames(run),
  ]);

  const tab: RunTab = runTabOf(single(parameters['tab']));
  const base = `/payroll/runs/${encodeURIComponent(run.payrollRunId)}?lang=${language}`;
  const checks =
    detail.checks === undefined
      ? undefined
      : {
          checked: new Set(detail.checks.map((one) => one.payrollResultId)),
          canMark: holds(profile, 'payroll.read-result'),
          back: `${base}&tab=employees`,
        };
  const counts: Partial<Record<RunTab, string>> = {
    ...(detail.results === undefined ? {} : { employees: count(detail.results.total) }),
    ...(detail.exceptions === undefined ? {} : { problems: count(detail.exceptions.length) }),
  };

  const body: Record<RunTab, () => ReactNode> = {
    employees: () => (
      <ResultsSection
        t={t}
        language={language}
        names={names}
        results={detail.results}
        {...(checks === undefined ? {} : { checks })}
      />
    ),
    review: () => <ReviewSection t={t} language={language} names={names} review={detail.review} />,
    problems: () => <ExceptionsSection t={t} language={language} exceptions={detail.exceptions} />,
    approvals: () => (
      <Stack gap={8}>
        <ApprovalsSection t={t} language={language} approvals={detail.approvals} />
        <AdjustmentsSection t={t} language={language} adjustments={detail.adjustments} />
      </Stack>
    ),
    accounting: () => (
      <Stack gap={8}>
        <ReconciliationSection t={t} language={language} reconciliation={detail.reconciliation} />
        <AccountingSection t={t} accounting={detail.accounting} />
      </Stack>
    ),
    payments: () => <PaymentsSection t={t} payments={detail.payments} />,
    details: () => (
      <Stack gap={6}>
        <RunCounts t={t} run={run} />
        <RunSummary t={t} language={language} run={run} names={runNames} />
      </Stack>
    ),
  };

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          above={
            <a
              href={`/payroll?lang=${language}`}
              className="text-xs text-muted-foreground underline underline-offset-4"
            >
              {t('payroll.label.backToPayroll')}
            </a>
          }
          title={<RunTitle t={t} language={language} run={run} names={runNames} />}
          description={runLead(t, run, runNames)}
        />

        <FlashBanner flash={flash} language={language} />

        <Stack gap={6}>
          <RunTop
            t={t}
            language={language}
            run={run}
            results={detail.results}
            actions={
              <RunActions
                t={t}
                language={language}
                run={run}
                exceptions={detail.exceptions ?? []}
                profile={profile}
                review={detail.review}
              />
            }
          />
          <RunBody
            menu={<RunMenu t={t} language={language} run={run} current={tab} counts={counts} />}
          >
            {body[tab]()}
          </RunBody>
        </Stack>
      </Page>
    </div>
  );
};

export default PayrollRunPage;
