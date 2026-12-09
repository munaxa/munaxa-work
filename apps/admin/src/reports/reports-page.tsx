import type { ReactNode } from 'react';
import { Alert, Button, Card } from '@munaxa/ui';

import type { Choice } from '../shell/form-kit';
import { FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { byEmployee, REPORT_GROUPS, type ReportDefinition, type ReportGroup } from './catalogue';
import { addDays } from './request';

/**
 * The Reports page: every report the person may download, grouped as HR thinks of them, each with
 * the few choices it needs and one **Download Excel** button.
 *
 * Each card is a plain GET form to the report's own address, so it works before any script has
 * loaded and the browser saves the file it gets back. Reports the person may not download are not
 * shown at all; the API still checks every figure inside the ones that are.
 */

export interface ReportsPageProps {
  readonly t: Translate;
  readonly language: Language;
  readonly reports: readonly ReportDefinition[];
  readonly departments: readonly Choice[];
  /** Every employee, for the one-employee choice (owner ask, 9 Dec 2026). */
  readonly employees: readonly Choice[];
  readonly runs: readonly Choice[];
  readonly today: string;
  /** A refusal from the last download, and which report it was about. */
  readonly problem?: { readonly code: string; readonly report?: string };
}

const PROBLEMS = new Set([
  'unauthenticated',
  'forbidden',
  'mfa-required',
  'unavailable',
  'dates',
  'too-long',
  'run',
]);

const firstOfMonth = (today: string): string => `${today.slice(0, 8)}01`;

const DateField = ({
  name,
  label,
  value,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string;
}): ReactNode => <TextInput name={name} type="date" label={label} defaultValue={value} required />;

const UntilField = ({ t, today }: { readonly t: Translate; readonly today: string }): ReactNode => (
  <TextInput
    name="to"
    type="date"
    label={t('admin.reports.field.until')}
    defaultValue={addDays(today, 90)}
    hint={t('admin.reports.field.untilHint')}
    required
  />
);

const RunField = ({
  t,
  runs,
}: {
  readonly t: Translate;
  readonly runs: readonly Choice[];
}): ReactNode => (
  <SelectInput
    name="run"
    label={t('admin.reports.field.run')}
    choices={runs}
    required
    placeholder={
      runs.length === 0 ? t('admin.reports.field.noRuns') : t('admin.reports.field.chooseRun')
    }
  />
);

/** One employee, or everybody: the same report with only that person's rows. */
const EmployeeField = ({
  t,
  report,
  employees,
}: {
  readonly t: Translate;
  readonly report: ReportDefinition;
  readonly employees: readonly Choice[];
}): ReactNode =>
  byEmployee(report) && employees.length > 0 ? (
    <SelectInput
      name="employee"
      label={t('admin.reports.field.employee')}
      choices={employees}
      placeholder={t('admin.reports.field.allEmployees')}
      hint={t('admin.reports.field.employeeHint')}
    />
  ) : null;

const Fields = ({
  t,
  report,
  departments,
  runs,
  today,
}: {
  readonly t: Translate;
  readonly report: ReportDefinition;
  readonly departments: readonly Choice[];
  readonly runs: readonly Choice[];
  readonly today: string;
}): ReactNode => {
  const department = report.byDepartment ? (
    <SelectInput
      name="unit"
      label={t('admin.reports.field.department')}
      choices={departments}
      placeholder={t('admin.reports.field.allDepartments')}
    />
  ) : null;

  switch (report.input) {
    case 'asOf':
      return (
        <FieldRow>
          <DateField name="asOf" label={t('admin.reports.field.asOf')} value={today} />
          {department}
        </FieldRow>
      );
    case 'ahead':
      return (
        <FieldRow>
          <UntilField t={t} today={today} />
          {department}
        </FieldRow>
      );
    case 'period':
      return (
        <>
          <FieldRow>
            <DateField
              name="from"
              label={t('admin.reports.field.from')}
              value={firstOfMonth(today)}
            />
            <DateField name="to" label={t('admin.reports.field.to')} value={today} />
          </FieldRow>
          {department}
        </>
      );
    case 'run':
      return <RunField t={t} runs={runs} />;
  }
};

const ReportCard = ({
  t,
  language,
  report,
  departments,
  employees,
  runs,
  today,
  problem,
}: Omit<ReportsPageProps, 'reports'> & { readonly report: ReportDefinition }): ReactNode => {
  const mine = problem?.report === report.id && PROBLEMS.has(problem.code);
  return (
    <Card id={report.id} className="flex scroll-mt-24 flex-col gap-4 p-6">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">{t(`admin.reports.report.${report.id}.title`)}</h3>
        <p className="text-sm text-muted-foreground">
          {t(`admin.reports.report.${report.id}.lead`)}
        </p>
        {report.maxDays !== undefined && report.input === 'period' && report.maxDays <= 62 ? (
          <p className="text-xs text-muted-foreground">{t('admin.reports.field.upTo62')}</p>
        ) : null}
      </div>
      {mine ? (
        <Alert tone="danger" live="status" title={t(`admin.reports.problem.${problem.code}`)}>
          {null}
        </Alert>
      ) : null}
      <form method="get" action={`/reports/${report.id}`} className="flex flex-col gap-4">
        <input type="hidden" name="lang" value={language} />
        <Fields t={t} report={report} departments={departments} runs={runs} today={today} />
        <EmployeeField t={t} report={report} employees={employees} />
        <div>
          <Button type="submit" disabled={report.input === 'run' && runs.length === 0}>
            {t('admin.reports.download')}
          </Button>
        </div>
      </form>
    </Card>
  );
};

export const ReportsPage = (props: ReportsPageProps): ReactNode => {
  const { t, reports, problem } = props;
  const byGroup = (group: ReportGroup) => reports.filter((report) => report.group === group);
  const general =
    problem !== undefined &&
    PROBLEMS.has(problem.code) &&
    !reports.some((report) => report.id === problem.report);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t('admin.reports.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('admin.reports.lead')}</p>
      </header>
      {general ? (
        <Alert tone="danger" live="status" title={t(`admin.reports.problem.${problem.code}`)}>
          {null}
        </Alert>
      ) : null}
      {reports.length === 0 ? (
        <Card className="p-6">
          <p className="text-sm">{t('admin.reports.none')}</p>
        </Card>
      ) : null}
      {REPORT_GROUPS.map((group) => {
        const mine = byGroup(group);
        if (mine.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`reports-${group}`} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 id={`reports-${group}`} className="text-lg font-medium">
                {t(`admin.reports.group.${group}`)}
              </h2>
              {group === 'pay' ? (
                <p className="text-sm text-muted-foreground">{t('admin.reports.payNote')}</p>
              ) : null}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {mine.map((report) => (
                <ReportCard key={report.id} {...props} report={report} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
};
