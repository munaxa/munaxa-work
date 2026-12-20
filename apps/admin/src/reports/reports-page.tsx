import type { ReactNode } from 'react';
import { Alert, Button, Card } from '@munaxa/ui';

import type { Choice } from '../shell/form-kit';
import { DateRangeInput, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { byEmployee, type ReportDefinition, type ReportId } from './catalogue';
import { columnKeysOf } from './report-columns';
import { linkTo, ReportList, titleOf } from './report-list';
import { addDays } from './request';

/**
 * The Reports page as one report builder (owner, 13 Dec 2026): every report the person may
 * download in a grouped list with a search on the left, and the chosen report's own choices on
 * the right, with the columns the file will hold and one **Download Excel** button.
 *
 * Choosing a report and searching are plain links and GET forms, so the page works before any
 * script has loaded and the browser saves the file it gets back. Reports the person may not
 * download are not listed at all; the API still checks every figure inside the ones that are.
 */

export interface ReportsPageProps {
  readonly t: Translate;
  readonly language: Language;
  readonly reports: readonly ReportDefinition[];
  readonly departments: readonly Choice[];
  /** Every employee, for the one-employee choice (owner ask, 9 Dec 2026). */
  readonly employees: readonly Choice[];
  readonly runs: readonly Choice[];
  /** The leave types, for the leave-type choice (owner, 13 Dec 2026). */
  readonly leaveTypes: readonly Choice[];
  readonly today: string;
  /** The report chosen in the list; the first one when none was. */
  readonly selected?: string;
  /** What was typed in the search box. */
  readonly query?: string;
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

// The chosen report on the right -------------------------------------------------------------------

const DateField = ({
  name,
  label,
  value,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string;
}): ReactNode => <TextInput name={name} type="date" label={label} defaultValue={value} required />;

const WhenFields = ({
  t,
  report,
  runs,
  today,
}: {
  readonly t: Translate;
  readonly report: ReportDefinition;
  readonly runs: readonly Choice[];
  readonly today: string;
}): ReactNode => {
  switch (report.input) {
    case 'asOf':
      return <DateField name="asOf" label={t('admin.reports.field.asOf')} value={today} />;
    case 'ahead':
      return (
        <TextInput
          name="to"
          type="date"
          label={t('admin.reports.field.until')}
          defaultValue={addDays(today, 90)}
          hint={t('admin.reports.field.untilHint')}
          required
        />
      );
    case 'period':
      return (
        <DateRangeInput
          label={`${t('admin.reports.field.from')} – ${t('admin.reports.field.to')}`}
          fromName="from"
          toName="to"
          defaultFrom={firstOfMonth(today)}
          defaultTo={today}
          required
        />
      );
    case 'run':
      return (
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
  }
};

/** Department, one employee and one leave type, where the report takes them. */
const WhoFields = ({
  t,
  report,
  departments,
  employees,
  leaveTypes,
}: Pick<ReportsPageProps, 't' | 'departments' | 'employees' | 'leaveTypes'> & {
  readonly report: ReportDefinition;
}): ReactNode => (
  <>
    {report.byDepartment ? (
      <SelectInput
        name="unit"
        label={t('admin.reports.field.department')}
        choices={departments}
        placeholder={t('admin.reports.field.allDepartments')}
      />
    ) : null}
    {byEmployee(report) && employees.length > 0 ? (
      <SelectInput
        name="employee"
        label={t('admin.reports.field.employee')}
        choices={employees}
        placeholder={t('admin.reports.field.allEmployees')}
      />
    ) : null}
    {report.byLeaveType === true && leaveTypes.length > 0 ? (
      <SelectInput
        name="leaveType"
        label={t('admin.reports.field.leaveType')}
        choices={leaveTypes}
        placeholder={t('admin.reports.field.allLeaveTypes')}
      />
    ) : null}
  </>
);

const LANGUAGES: readonly { readonly value: Language; readonly label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'العربية' },
];

/** The file's own language: the page's by default. */
const FileLanguage = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <fieldset className="flex flex-col gap-1.5">
    <legend className="mb-1.5 text-sm font-medium">{t('admin.reports.field.fileLanguage')}</legend>
    <div className="flex gap-2">
      {LANGUAGES.map((choice) => (
        <label key={choice.value} className="cursor-pointer">
          <input
            type="radio"
            name="file"
            value={choice.value}
            defaultChecked={choice.value === language}
            className="peer sr-only"
          />
          <span
            lang={choice.value}
            className="inline-block rounded-md border border-border px-4 py-1.5 text-sm peer-checked:border-[#5b1a2b] peer-checked:bg-[#5b1a2b] peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
          >
            {choice.label}
          </span>
        </label>
      ))}
    </div>
  </fieldset>
);

const ColumnsPreview = ({ t, id }: { readonly t: Translate; readonly id: ReportId }): ReactNode => (
  <div className="flex flex-col gap-2 rounded-lg bg-muted/60 p-4">
    <p className="text-sm font-semibold">{t('admin.reports.columnsTitle')}</p>
    <ul className="flex flex-wrap gap-1.5">
      {columnKeysOf(id).map((key) => (
        <li
          key={key}
          className="rounded-full border border-border bg-background px-2.5 py-0.5 text-xs"
        >
          {t(`admin.reports.column.${key}`)}
        </li>
      ))}
    </ul>
  </div>
);

const ReportHeader = ({
  t,
  report,
}: {
  readonly t: Translate;
  readonly report: ReportDefinition;
}): ReactNode => (
  <div className="flex flex-col gap-1">
    <p className="text-xs text-muted-foreground">
      {t(`admin.reports.group.${report.group}`)}
      {report.group === 'pay' ? ` · ${t('admin.reports.salaryRole')}` : ''}
    </p>
    <h2 id="report-title" className="font-display text-2xl font-semibold">
      {titleOf(t, report.id)}
    </h2>
    <p className="text-sm text-muted-foreground">{t(`admin.reports.report.${report.id}.lead`)}</p>
    {report.maxDays !== undefined && report.input === 'period' && report.maxDays <= 62 ? (
      <p className="text-xs text-muted-foreground">{t('admin.reports.field.upTo62')}</p>
    ) : null}
  </div>
);

const ReportPanel = (
  props: ReportsPageProps & { readonly report: ReportDefinition },
): ReactNode => {
  const { t, language, report, runs, today, problem } = props;
  const mine = problem?.report === report.id && PROBLEMS.has(problem.code);
  return (
    <Card aria-labelledby="report-title" className="flex flex-col gap-5 p-6">
      <ReportHeader t={t} report={report} />
      {mine ? (
        <Alert tone="danger" live="status" title={t(`admin.reports.problem.${problem.code}`)}>
          {null}
        </Alert>
      ) : null}
      <form method="get" action={`/reports/${report.id}`} className="flex flex-col gap-5">
        <input type="hidden" name="lang" value={language} />
        <div className="grid gap-4 sm:grid-cols-2">
          <WhenFields t={t} report={report} runs={runs} today={today} />
          <WhoFields {...props} />
        </div>
        <FileLanguage t={t} language={language} />
        <ColumnsPreview t={t} id={report.id} />
        <div className="flex justify-end gap-2">
          <a
            href={linkTo(language, report.id, undefined)}
            className="inline-flex items-center rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
          >
            {t('admin.reports.reset')}
          </a>
          <Button type="submit" disabled={report.input === 'run' && runs.length === 0}>
            {t('admin.reports.download')}
          </Button>
        </div>
      </form>
    </Card>
  );
};

/** The report the list points at: the one asked for, else the first. */
export const chosenReport = (
  reports: readonly ReportDefinition[],
  selected: string | undefined,
): ReportDefinition | undefined => reports.find((report) => report.id === selected) ?? reports[0];

export const ReportsPage = (props: ReportsPageProps): ReactNode => {
  const { t, language, reports, problem, query } = props;
  const report = chosenReport(reports, props.selected);
  const general =
    problem !== undefined &&
    PROBLEMS.has(problem.code) &&
    !reports.some((one) => one.id === problem.report);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-semibold">{t('admin.reports.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('admin.reports.lead')}</p>
      </header>
      {general ? (
        <Alert tone="danger" live="status" title={t(`admin.reports.problem.${problem.code}`)}>
          {null}
        </Alert>
      ) : null}
      {report === undefined ? (
        <Card className="p-6">
          <p className="text-sm">{t('admin.reports.none')}</p>
        </Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[18rem_1fr]">
          <ReportList
            t={t}
            language={language}
            reports={reports}
            selected={report.id}
            query={query}
          />
          <ReportPanel {...props} report={report} />
        </div>
      )}
    </div>
  );
};
