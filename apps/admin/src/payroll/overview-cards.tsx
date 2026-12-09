import type { ReactNode } from 'react';
import { Badge, Card, KpiGrid, StatCard } from '@munaxa/ui';
import type {
  PayrollDashboardView,
  PayrollPeriodView,
  PayrollRunView,
} from '@work/payroll/contracts';

import { CardHeading } from '../home/today';
import type { PayrollProps } from './frame';
import type { Language } from './locale';
import {
  changeOf,
  money,
  monthName,
  neighbours,
  periodHref,
  STEPS,
  stepsOf,
  type RunMoney,
  type RunWithMoney,
  type Step,
  type StepState,
} from './overview';
import { RUN_TONE } from './tones';

/**
 * The cards of Payroll's Overview (owner pick 9 Dec 2026). The figures come from `./overview`,
 * which reads and adds them up; these only lay them out.
 */

const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  Object.entries(values).reduce(
    (out, [key, value]) => out.replaceAll(`{${key}}`, String(value)),
    text,
  );

const monthOf = (chosen: PayrollPeriodView | undefined, language: Language): string =>
  chosen === undefined ? '' : monthName(chosen, language);

const ARROW = 'inline-flex size-10 items-center justify-center rounded-xl text-lg';

const Step = ({
  to,
  label,
  glyph,
  language,
}: {
  readonly to: PayrollPeriodView | undefined;
  readonly label: string;
  readonly glyph: string;
  readonly language: Language;
}): ReactNode =>
  to === undefined ? (
    <span className={`${ARROW} text-muted-foreground/40`} aria-hidden="true">
      <span className="rtl:-scale-x-100">{glyph}</span>
    </span>
  ) : (
    <a
      href={periodHref(language, to)}
      aria-label={label}
      className={`${ARROW} text-muted-foreground hover:bg-muted hover:text-foreground`}
    >
      <span aria-hidden="true" className="rtl:-scale-x-100">
        {glyph}
      </span>
    </a>
  );

/** The previous and next pay period around the chosen one. */
export const MonthStepper = ({
  t,
  language,
  periods,
  chosen,
}: PayrollProps & {
  readonly language: Language;
  readonly periods: readonly PayrollPeriodView[];
  readonly chosen: PayrollPeriodView;
}): ReactNode => {
  const { before, after } = neighbours(periods, chosen);
  return (
    <nav
      aria-label={t('admin.payrollOverview.chooseMonth')}
      className="inline-flex items-center rounded-2xl border border-border bg-card"
    >
      <Step
        to={before}
        label={t('admin.payrollOverview.previousMonth')}
        glyph="‹"
        language={language}
      />
      <span className="px-2 text-sm font-semibold">
        <bdi>{monthName(chosen, language)}</bdi>
      </span>
      <Step to={after} label={t('admin.payrollOverview.nextMonth')} glyph="›" language={language} />
    </nav>
  );
};

type Tone = 'default' | 'success' | 'warning' | 'danger';

/** A count tile, toned only when there is something to see. */
const Count = ({
  label,
  value,
  tone,
}: {
  readonly label: string;
  readonly value: number | undefined;
  readonly tone: Tone;
}): ReactNode => (
  <StatCard
    label={label}
    value={value ?? '—'}
    tone={value !== undefined && value > 0 ? tone : 'default'}
  />
);

/** Net pay for the month, and how it moved from the month before. */
const NetPay = ({
  t,
  month,
  main,
  before,
}: PayrollProps & {
  readonly month: string;
  readonly main: RunMoney;
  readonly before: RunMoney | undefined;
}): ReactNode => {
  const change = changeOf(main.net, before?.net);
  const delta =
    change === undefined
      ? {}
      : {
          delta: {
            value: change,
            label: fill(t('admin.payrollOverview.onLastMonth'), {
              change: `${change > 0 ? '+' : ''}${change.toFixed(1)}%`,
            }),
          },
        };
  return (
    <StatCard
      label={fill(t('admin.payrollOverview.netPay'), { month })}
      value={
        <span className="whitespace-nowrap text-xl">
          {money(main.currencyCode, main.net, main.exponent)}
        </span>
      }
      {...delta}
    />
  );
};

/** The chosen month's tiles. Net pay only when the money could be read. */
export const PayTiles = ({
  t,
  language,
  dashboard,
  current,
  previous,
  chosen,
}: PayrollProps & {
  readonly language: Language;
  readonly dashboard: PayrollDashboardView | undefined;
  readonly current: RunWithMoney | undefined;
  readonly previous: RunWithMoney | undefined;
  readonly chosen: PayrollPeriodView | undefined;
}): ReactNode => {
  const main = current?.money?.[0];
  const before = previous?.money?.find((m) => m.currencyCode === main?.currencyCode);
  const counts: Partial<PayrollDashboardView> = dashboard ?? {};
  return (
    <KpiGrid cols={{ base: 2, md: 3, lg: 5 }}>
      {main === undefined ? null : (
        <NetPay t={t} month={monthOf(chosen, language)} main={main} before={before} />
      )}
      <Count
        label={t('admin.payrollOverview.people')}
        value={current?.run.populationSize}
        tone="default"
      />
      <Count
        label={t('payroll.label.awaitingApproval')}
        value={counts.runsAwaitingApproval}
        tone="warning"
      />
      <Count
        label={t('admin.payrollOverview.problems')}
        value={counts.unresolvedExceptions}
        tone="danger"
      />
      <Count
        label={t('payroll.label.finalizedThisMonth')}
        value={counts.finalizedThisMonth}
        tone="success"
      />
      {(counts.staleRuns ?? 0) > 0 ? (
        <Count label={t('payroll.label.staleRuns')} value={counts.staleRuns} tone="danger" />
      ) : null}
    </KpiGrid>
  );
};

const DOT = 'flex size-7 shrink-0 items-center justify-center rounded-full text-xs';

const Dot = ({ state, number }: { readonly state: StepState; readonly number: number }) => {
  if (state === 'done') {
    return <span className={`${DOT} bg-success font-bold text-success-foreground`}>✓</span>;
  }
  if (state === 'now') {
    return <span className={`${DOT} bg-primary font-bold text-primary-foreground`}>{number}</span>;
  }
  return <span className={`${DOT} border-2 border-border text-muted-foreground`}>{number}</span>;
};

const stepLead = (t: PayrollProps['t'], step: Step, run: PayrollRunView | undefined): string =>
  step === 'fix' && run !== undefined && run.exceptionCount > 0
    ? fill(t('admin.payrollOverview.stepLead.fixCount'), { count: run.exceptionCount })
    : t(`admin.payrollOverview.stepLead.${step}`);

/** The five steps every month's pay goes through, and which one this month is on. */
export const StepsCard = ({
  t,
  language,
  run,
}: PayrollProps & {
  readonly language: Language;
  readonly run: PayrollRunView | undefined;
}): ReactNode => {
  const states = stepsOf(run);
  const open =
    run === undefined
      ? {}
      : {
          action: {
            href: `/payroll/runs/${run.payrollRunId}?lang=${language}`,
            label: t('admin.payrollOverview.openRun'),
          },
        };
  return (
    <Card className="flex flex-col gap-4 rounded-2xl p-5">
      <CardHeading title={t('admin.payrollOverview.steps')} {...open} />
      <ol className="flex flex-col gap-3.5">
        {STEPS.map((step, index) => (
          <li
            key={step}
            className="flex gap-3"
            aria-current={states[step] === 'now' ? 'step' : undefined}
          >
            <Dot state={states[step]} number={index + 1} />
            <span className="flex flex-col">
              <span className="text-sm font-semibold">
                {t(`admin.payrollOverview.step.${step}`)}
              </span>
              <span className="text-xs text-muted-foreground">{stepLead(t, step, run)}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
};

const HEAD = 'px-3 py-2 text-start text-xs font-semibold text-muted-foreground';
const NUM = 'whitespace-nowrap px-3 py-2.5 text-end tabular-nums';

const RunRow = ({
  t,
  language,
  one,
  withMoney,
}: PayrollProps & {
  readonly language: Language;
  readonly one: RunWithMoney;
  readonly withMoney: boolean;
}): ReactNode => {
  const { run, period } = one;
  const main = one.money?.[0];
  const cell = (pick: (m: RunMoney) => bigint) =>
    main === undefined ? '—' : money(main.currencyCode, pick(main), main.exponent);
  return (
    <tr className="border-t border-border">
      <td className="whitespace-nowrap px-3 py-2.5 font-medium">
        <a
          href={`/payroll/runs/${run.payrollRunId}?lang=${language}`}
          className="hover:text-primary hover:underline"
        >
          <bdi>{period === undefined ? run.runSequence : monthName(period, language)}</bdi>
        </a>
      </td>
      <td className={NUM}>{run.populationSize}</td>
      {withMoney ? (
        <>
          <td className={NUM}>{cell((m) => m.gross)}</td>
          <td className={NUM}>{cell((m) => m.deductions)}</td>
          <td className={`${NUM} font-semibold`}>{cell((m) => m.net)}</td>
        </>
      ) : null}
      <td className="px-3 py-2.5">
        <Badge tone={RUN_TONE[run.status] ?? 'muted'}>
          <span className="whitespace-nowrap">{t(`payroll.status.${run.status}`)}</span>
        </Badge>
      </td>
    </tr>
  );
};

const RunsHead = ({ t, withMoney }: PayrollProps & { readonly withMoney: boolean }) => (
  <thead>
    <tr>
      <th className={HEAD}>{t('admin.payrollOverview.month')}</th>
      <th className={`${HEAD} text-end`}>{t('admin.payrollOverview.peopleShort')}</th>
      {withMoney ? (
        <>
          <th className={`${HEAD} text-end`}>{t('admin.payrollOverview.gross')}</th>
          <th className={`${HEAD} text-end`}>{t('admin.payrollOverview.deductions')}</th>
          <th className={`${HEAD} text-end`}>{t('admin.payrollOverview.net')}</th>
        </>
      ) : null}
      <th className={HEAD}>{t('payroll.label.status')}</th>
    </tr>
  </thead>
);

/** The recent runs with their money, newest month first. */
export const RecentRuns = ({
  t,
  language,
  runs,
}: PayrollProps & {
  readonly language: Language;
  readonly runs: readonly RunWithMoney[];
}): ReactNode => {
  const withMoney = runs.some((one) => one.money !== undefined);
  return (
    <Card className="flex min-w-0 flex-col gap-3 rounded-2xl p-5">
      <CardHeading
        title={t('admin.payrollOverview.recent')}
        action={{
          href: `/payroll?view=runs&lang=${language}`,
          label: t('admin.payrollOverview.allRuns'),
        }}
      />
      {runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('payroll.label.noRuns')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <RunsHead t={t} withMoney={withMoney} />
            <tbody>
              {runs.map((one) => (
                <RunRow
                  key={one.run.payrollRunId}
                  t={t}
                  language={language}
                  one={one}
                  withMoney={withMoney}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
};
