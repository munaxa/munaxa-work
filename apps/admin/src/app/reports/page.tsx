import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { PayrollPeriodView, PayrollRunView } from '@work/payroll/contracts';

import { byEmployee, reportsFor } from '../../reports/catalogue';
import { companyToday } from '../../reports/dates';
import { ReportsPage } from '../../reports/reports-page';
import { shortDate } from '../../reports/cells';
import { apiRead } from '../../shell/api-request';
import { employmentChoices, unitChoices } from '../../shell/choices';
import type { Choice } from '../../shell/form-kit';
import { directionOf } from '../../shell/locale';
import { pageContext, type SearchParameters } from '../../shell/page-context';

export const metadata: Metadata = { title: 'Reports' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

interface Paged<TItem> {
  readonly items: readonly TItem[];
}

/** The most recent pay runs, newest first, named by their period. */
const runChoices = async (t: (key: string) => string): Promise<Choice[]> => {
  const [runs, periods] = await Promise.all([
    apiRead<Paged<PayrollRunView>>('/payroll/runs?page=1&size=50'),
    apiRead<Paged<PayrollPeriodView>>('/payroll/periods?page=1&size=100'),
  ]);
  const byId = new Map((periods?.items ?? []).map((period) => [period.payrollPeriodId, period]));
  return [...(runs?.items ?? [])]
    .sort((a, b) => {
      const pa = byId.get(a.payrollPeriodId)?.periodStart ?? '';
      const pb = byId.get(b.payrollPeriodId)?.periodStart ?? '';
      return pb.localeCompare(pa) || b.runSequence - a.runSequence;
    })
    .map((run) => {
      const period = byId.get(run.payrollPeriodId);
      const when =
        period === undefined
          ? ''
          : `${period.code} (${shortDate(period.periodStart)} – ${shortDate(period.periodEnd)}) · `;
      const status = t(`admin.reports.codes.runStatus.${run.status}`);
      return {
        value: run.payrollRunId,
        label: `${when}${t('admin.reports.heading.payRun')} ${String(run.runSequence)} · ${status.startsWith('admin.') ? run.status : status}`,
      };
    });
};

/** Every HR report the person may download as Excel (owner ask, 7 Dec 2026). */
const Reports = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/reports', searchParams);
  const { language, t, profile } = context;
  const reports = reportsFor(profile?.grants ?? []);
  const needsRuns = reports.some((report) => report.input === 'run');
  const [departments, runs, employees] = await Promise.all([
    reports.length === 0 ? Promise.resolve([]) : unitChoices(language),
    needsRuns ? runChoices(t) : Promise.resolve([]),
    reports.some(byEmployee) ? employmentChoices(language) : Promise.resolve([]),
  ]);
  const code = context.parameter('problem');
  const report = context.parameter('report');

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-5xl flex-col gap-6 p-8"
    >
      <ReportsPage
        t={t}
        language={language}
        reports={reports}
        departments={departments}
        employees={employees}
        runs={runs}
        today={companyToday()}
        {...(code === undefined
          ? {}
          : { problem: { code, ...(report === undefined ? {} : { report }) } })}
      />
    </div>
  );
};

export default Reports;
