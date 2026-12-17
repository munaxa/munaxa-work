import type { ReactNode } from 'react';
import type { PayrollPeriodView, PayrollRunView } from '@work/payroll/contracts';

import { InlineAction } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { calculatePayroll } from './actions';
import { Cell, Clear, Isolated, PayrollSection, Refused, Row, Rows, Term } from './frame';
import { count, day } from './exact';
import type { Language, Translate } from './locale';
import type { Listing } from './api';
import { RUN_TONE } from './tones';
import { monthName } from './overview';

/**
 * Pay runs, one row per month (owner, 17 Dec 2026: "redesign the run payroll as a table" and "I
 * don't understand the payroll runs").
 *
 * The page used to show two lists that did not meet: the open periods with a button each, and the
 * runs by number and kind ("2 · correction") with nothing saying which month a run was for. Here
 * each month is one row: its name, its dates, where its latest run is, every run it has had in
 * plain words, and the one next step for it. A month's runs are the runs whose period is that
 * month; which is latest is the highest run number, as Payroll numbers them within a period.
 */

const WAITING = new Set(['calculated', 'stale', 'approved']);

export interface MonthRuns {
  readonly period: PayrollPeriodView;
  /** Newest first. */
  readonly runs: readonly PayrollRunView[];
}

/**
 * The months to show: every open month and every month that has a run, newest month first. A
 * closed month with no run is history nobody acts on, so it is left to Pay periods.
 */
export const monthsOf = (
  periods: readonly PayrollPeriodView[],
  runs: readonly PayrollRunView[],
): MonthRuns[] =>
  periods
    .map((period) => ({
      period,
      runs: [...runs]
        .filter((run) => run.payrollPeriodId === period.payrollPeriodId)
        .sort((left, right) => right.runSequence - left.runSequence),
    }))
    .filter((month) => month.period.status === 'open' || month.runs.length > 0)
    .sort((left, right) => right.period.periodStart.localeCompare(left.period.periodStart));

/** One run as people say it: "Run 2: redo after a reversal". */
const RunName = ({
  t,
  language,
  run,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly run: PayrollRunView;
}): ReactNode => (
  <a
    href={`/payroll/runs/${encodeURIComponent(run.payrollRunId)}?lang=${language}`}
    className="underline underline-offset-4"
  >
    {t('admin.monthRuns.run')} <Isolated>{count(run.runSequence)}</Isolated>:{' '}
    {t(`admin.monthRuns.kind.${run.runKind}`)}
  </a>
);

/** The one thing to do next for a month. */
const NextStep = ({
  t,
  language,
  month,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly month: MonthRuns;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const latest = month.runs[0];
  const back = `/payroll?view=runs&lang=${language}`;
  if (latest !== undefined && WAITING.has(latest.status)) {
    return (
      <a
        href={`/payroll/runs/${encodeURIComponent(latest.payrollRunId)}?lang=${language}`}
        className="inline-flex h-9 items-center rounded-xl bg-primary px-3 text-sm font-semibold whitespace-nowrap text-primary-foreground hover:bg-primary/90"
      >
        {t(
          latest.status === 'approved'
            ? 'admin.monthRuns.openToFinish'
            : 'admin.monthRuns.openToCheck',
        )}
      </a>
    );
  }
  const canCalculate =
    month.period.status === 'open' &&
    holds(profile, 'payroll.calculate') &&
    (latest === undefined || latest.status === 'reversed' || latest.status === 'failed');
  if (canCalculate) {
    return (
      <InlineAction
        action={calculatePayroll}
        back={back}
        fields={{ payrollPeriodId: month.period.payrollPeriodId, lang: language }}
        label={t('admin.payrollRun.calculate')}
        variant="default"
      />
    );
  }
  if (latest !== undefined) {
    return (
      <a
        href={`/payroll/runs/${encodeURIComponent(latest.payrollRunId)}?lang=${language}`}
        className="text-sm underline underline-offset-4"
      >
        {t('admin.monthRuns.open')}
      </a>
    );
  }
  return <span className="text-sm text-muted-foreground">{t('admin.monthRuns.nothingYet')}</span>;
};

/** One month: its dates, where it stands, its runs and what to do next. */
const MonthRow = ({
  t,
  language,
  month,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly month: MonthRuns;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const latest = month.runs[0];
  return (
    <Row>
      <Cell>
        <span className="font-semibold">{monthName(month.period, language)}</span>
      </Cell>
      <Cell>
        <span className="whitespace-nowrap">
          <bdi>{day(month.period.periodStart)}</bdi> – <bdi>{day(month.period.periodEnd)}</bdi>
        </span>
      </Cell>
      <Cell>
        {latest === undefined ? (
          <span className="text-sm text-muted-foreground">
            {t('admin.monthRuns.notCalculated')}
          </span>
        ) : (
          <Term t={t} group="status" value={latest.status} tone={RUN_TONE[latest.status]} />
        )}
      </Cell>
      <Cell>
        <RunList t={t} language={language} runs={month.runs} />
      </Cell>
      <Cell numeric>{latest === undefined ? '—' : count(latest.resultCount)}</Cell>
      <Cell>
        <NextStep t={t} language={language} month={month} profile={profile} />
      </Cell>
    </Row>
  );
};

/** The month's runs, newest first, each with its status beside it after the first. */
const RunList = ({
  t,
  language,
  runs,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly runs: readonly PayrollRunView[];
}): ReactNode =>
  runs.length === 0 ? (
    <span className="text-sm text-muted-foreground">—</span>
  ) : (
    <ul className="flex flex-col gap-1 text-sm">
      {runs.map((run, index) => (
        <li key={run.payrollRunId}>
          <RunName t={t} language={language} run={run} />
          {index === 0 ? null : (
            <span className="ms-2 text-xs text-muted-foreground">
              {t(`payroll.status.${run.status}`)}
            </span>
          )}
        </li>
      ))}
    </ul>
  );

export const MonthRunsSection = ({
  t,
  language,
  periods,
  runs,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly periods: Listing<PayrollPeriodView> | undefined;
  readonly runs: Listing<PayrollRunView> | undefined;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const title = t('admin.monthRuns.title');
  if (periods === undefined || runs === undefined) return <Refused t={t} title={title} />;
  const months = monthsOf(periods.items, runs.items);
  if (months.length === 0) return <Clear t={t} title={title} message="payroll.label.noRuns" />;

  return (
    <PayrollSection title={title} description={t('admin.monthRuns.lead')}>
      <Rows
        headings={[
          t('admin.monthRuns.month'),
          t('admin.monthRuns.dates'),
          t('admin.monthRuns.status'),
          t('admin.monthRuns.runs'),
          t('admin.monthRuns.people'),
          t('admin.monthRuns.next'),
        ]}
        numeric={[4]}
      >
        {months.map((month) => (
          <MonthRow
            key={month.period.payrollPeriodId}
            t={t}
            language={language}
            month={month}
            profile={profile}
          />
        ))}
      </Rows>
    </PayrollSection>
  );
};
