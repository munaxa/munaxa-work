import type { ReactNode } from 'react';
import type { PayrollResultView, PayrollRunView } from '@work/payroll/contracts';
import { Badge } from '@munaxa/ui';

import type { Listing, RunNames } from './api';
import { Isolated, type PayrollProps } from './frame';
import { count, instant } from './exact';
import type { Language } from './locale';
import { formatMinor, monthName, STEPS, stepsOf, type StepState } from './overview';
import { RUN_TONE } from './tones';

/**
 * The top of one pay run (owner pick B, 17 Dec 2026): the month and the run as the heading, the
 * steps the run goes through with the one it is on, its money, and then a side menu that opens one
 * part of the run at a time beside it.
 * It replaces a long page of stacked sections under an "On this page" bar.
 */

export const RUN_TABS = [
  'employees',
  'review',
  'problems',
  'approvals',
  'accounting',
  'payments',
  'details',
] as const;
export type RunTab = (typeof RUN_TABS)[number];

export const runTabOf = (value: string | undefined): RunTab =>
  (RUN_TABS as readonly string[]).includes(value ?? '') ? (value as RunTab) : 'employees';

/** "December 2026 · Run 1", or "Run 1" when the month could not be read. */
export const RunTitle = ({
  t,
  language,
  run,
  names,
}: PayrollProps & {
  readonly language: Language;
  readonly run: PayrollRunView;
  readonly names: RunNames;
}): ReactNode => (
  <>
    {names.periodView === undefined ? null : (
      <>
        <bdi>{monthName(names.periodView, language)}</bdi> ·{' '}
      </>
    )}
    {t('payroll.label.run')} <Isolated>{count(run.runSequence)}</Isolated>
  </>
);

/** The line under the title: the dates and what kind of run this is, in plain words. */
export const runLead = (t: PayrollProps['t'], run: PayrollRunView, names: RunNames): string => {
  const kind = t(`admin.monthRuns.kind.${run.runKind}`);
  const period = names.periodView;
  return period === undefined
    ? kind
    : `${period.periodStart.slice(0, 10)} – ${period.periodEnd.slice(0, 10)} · ${kind}`;
};

const DOT: Record<StepState, string> = {
  done: 'border-primary bg-primary',
  now: 'border-primary bg-card ring-4 ring-primary/15',
  later: 'border-border bg-muted',
};
const LINE: Record<StepState, string> = {
  done: 'bg-primary',
  now: 'bg-border',
  later: 'bg-border',
};

/** A time as the API sent it: an ISO string (typed as a Date in the contract). */
const textOf = (at: Date | string | undefined): string | undefined =>
  at === undefined ? undefined : typeof at === 'string' ? at : at.toISOString();

/** The five steps across, the one the run is on marked. */
const StepLine = ({
  t,
  language,
  run,
}: PayrollProps & { readonly language: Language; readonly run: PayrollRunView }): ReactNode => {
  const states = stepsOf(run);
  const when: Partial<Record<(typeof STEPS)[number], string | undefined>> = {
    calculate: textOf(run.calculatedAt),
    approve: textOf(run.approvedAt),
    finalize: textOf(run.finalizedAt),
  };
  return (
    <ol className="grid grid-cols-5 gap-0">
      {STEPS.map((step) => {
        const state = states[step];
        const at = when[step];
        return (
          <li
            key={step}
            className="relative flex flex-col items-center gap-2 pt-1 text-center"
            aria-current={state === 'now' ? 'step' : undefined}
          >
            <span className={`absolute top-[0.7rem] h-[3px] w-full ${LINE[state]}`} aria-hidden />
            <span
              className={`relative z-[1] size-4 rounded-full border-[3px] ${DOT[state]}`}
              aria-hidden
            />
            <span
              className={`text-xs ${state === 'later' ? 'text-muted-foreground' : 'font-semibold text-primary'}`}
            >
              {t(`admin.payrollOverview.step.${step}`)}
            </span>
            {state === 'done' && at !== undefined ? (
              <span className="text-[11px] text-muted-foreground">
                <bdi>{instant(at, language)}</bdi>
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
};

/** The run's money from its results, when every result was read and all are in one currency. */
const totalsOf = (
  results: Listing<PayrollResultView> | undefined,
):
  | {
      readonly gross: string;
      readonly deductions: string;
      readonly net: string;
      readonly currency: string;
    }
  | undefined => {
  if (results === undefined || results.items.length === 0) return undefined;
  if (results.items.length < results.total) return undefined;
  const first = results.items[0];
  if (first === undefined) return undefined;
  if (results.items.some((one) => one.currencyCode !== first.currencyCode)) return undefined;
  const sum = (pick: (one: PayrollResultView) => string): bigint =>
    results.items.reduce((total, one) => total + BigInt(pick(one)), 0n);
  const exponent = first.currencyExponent;
  return {
    currency: first.currencyCode,
    gross: formatMinor(
      sum((one) => one.gross.amountMinor),
      exponent,
    ),
    deductions: formatMinor(
      sum((one) => one.totalDeductions.amountMinor),
      exponent,
    ),
    net: formatMinor(
      sum((one) => one.net.amountMinor),
      exponent,
    ),
  };
};

const Figure = ({
  label,
  value,
  unit,
}: {
  readonly label: string;
  readonly value: string;
  readonly unit?: string | undefined;
}): ReactNode => (
  <div className="rounded-xl bg-muted/40 px-4 py-3">
    <div className="text-sm text-muted-foreground">{label}</div>
    <div className="mt-1 text-xl font-bold tabular-nums text-primary">
      <bdi>{value}</bdi>
      {unit === undefined ? null : (
        <span className="ms-1.5 text-xs font-medium text-muted-foreground">{unit}</span>
      )}
    </div>
  </div>
);

type Totals = ReturnType<typeof totalsOf>;

/** Gross, deductions and net, or a dash each where the run's money could not be added up. */
const MoneyFigures = ({ t, totals }: PayrollProps & { readonly totals: Totals }): ReactNode =>
  totals === undefined ? (
    <>
      <Figure label={t('payroll.label.gross')} value="—" />
      <Figure label={t('payroll.label.totalDeductions')} value="—" />
      <Figure label={t('admin.payrollRunPage.netToBank')} value="—" />
    </>
  ) : (
    <>
      <Figure label={t('payroll.label.gross')} value={totals.gross} unit={totals.currency} />
      <Figure
        label={t('payroll.label.totalDeductions')}
        value={totals.deductions}
        unit={totals.currency}
      />
      <Figure
        label={t('admin.payrollRunPage.netToBank')}
        value={totals.net}
        unit={totals.currency}
      />
    </>
  );

/** Where the run is, its buttons, and its money. */
export const RunTop = ({
  t,
  language,
  run,
  results,
  actions,
}: PayrollProps & {
  readonly language: Language;
  readonly run: PayrollRunView;
  readonly results: Listing<PayrollResultView> | undefined;
  readonly actions: ReactNode;
}): ReactNode => (
  <section className="work-panel flex flex-col gap-5 rounded-2xl border border-border bg-card p-5">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-base font-semibold">{t('admin.payrollRunPage.whereItIs')}</h2>
      <Badge tone={RUN_TONE[run.status] ?? 'muted'}>{t(`payroll.status.${run.status}`)}</Badge>
    </div>
    <StepLine t={t} language={language} run={run} />
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Figure
        label={t('admin.payrollRunPage.peoplePaid')}
        value={`${count(run.resultCount)} / ${count(run.populationSize)}`}
      />
      <MoneyFigures t={t} totals={totalsOf(results)} />
    </div>
    {actions}
  </section>
);

/** The side menu beside the run's parts, each with its count where one is known. */
export const RunMenu = ({
  t,
  language,
  run,
  current,
  counts,
}: PayrollProps & {
  readonly language: Language;
  readonly run: PayrollRunView;
  readonly current: RunTab;
  readonly counts: Partial<Record<RunTab, string>>;
}): ReactNode => (
  <nav
    id="run-employees"
    aria-label={t('admin.payrollRunPage.tabs')}
    className="flex scroll-mt-24 flex-col gap-0.5 self-start rounded-2xl border border-border bg-card p-2.5 lg:sticky lg:top-20"
  >
    {RUN_TABS.map((tab) => (
      <a
        key={tab}
        href={`/payroll/runs/${encodeURIComponent(run.payrollRunId)}?lang=${language}&tab=${tab}#run-employees`}
        aria-current={tab === current ? 'page' : undefined}
        className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm ${
          tab === current
            ? 'bg-primary/10 font-semibold text-primary'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        }`}
      >
        <span>{t(`admin.payrollRunPage.tab.${tab}`)}</span>
        {counts[tab] === undefined ? null : (
          <span className="text-xs tabular-nums text-muted-foreground">{counts[tab]}</span>
        )}
      </a>
    ))}
  </nav>
);

/** The menu on the start side and the open part beside it; stacked on a narrow screen. */
export const RunBody = ({
  menu,
  children,
}: {
  readonly menu: ReactNode;
  readonly children: ReactNode;
}): ReactNode => (
  <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
    {menu}
    <div className="min-w-0">{children}</div>
  </div>
);
