import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type {
  CompensationComponentView,
  CompensationPlanView,
  PayGradeView,
} from '@work/compensation/contracts';

import { FieldRow, SelectInput, TextAreaInput, TextInput } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';
import { PanelCancel, SidePanel } from '../shell/side-panel';

import { salaryElements } from './allowance-form';
import { gradeLabel } from './grade-forms';
import { SalaryHistoryTable } from './salary-history-table';
import type { SalaryHistory } from './salary-history';
import { ADJUSTMENT_REASONS, payBasis } from './setup-forms';
import { assignSalary, recordAdjustment } from './setup-actions';

/**
 * Salary from the person (owner test 20 Dec 2026, items 10 and 10b).
 *
 * "Set salary" is for somebody with no salary yet: on each row of "Employees without pay" and on
 * the person's page. Once a salary is set it is never edited in place: "Raise or change salary"
 * records a new amount from a date with the reason, which goes for approval like any pay change,
 * and the old amount stays in the history.
 */

type Translate = (key: string) => string;

const SALARY_READ = 'compensation.salary.read';

interface PanelProps {
  readonly t: Translate;
  readonly language: string;
  readonly employmentId: string;
  readonly who: string;
  readonly plans: readonly CompensationPlanView[];
  readonly components: readonly CompensationComponentView[];
  readonly back: string;
  /** Salary grades, when the company has any: the salary may be given in one. */
  readonly grades?: readonly PayGradeView[] | undefined;
}

const today = (): string => new Date().toISOString().slice(0, 10);

/** Which pay item, the amount and the date: the same three fields on both panels. */
const AmountFields = ({
  t,
  language,
  components,
  basicId,
  currency,
  itemLabel,
  amountLabel,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly components: readonly CompensationComponentView[];
  readonly basicId: string;
  readonly currency: string;
  readonly itemLabel: string;
  readonly amountLabel: string;
}): ReactNode => {
  const elements = salaryElements(components);
  return (
    <>
      <input type="hidden" name="currencyCode" value={currency} />
      {elements.length > 1 ? (
        <SelectInput
          name="componentId"
          label={itemLabel}
          choices={elements.map((one) => ({
            value: one.componentId,
            label: language === 'ar' ? one.name.ar : one.name.en,
          }))}
          defaultValue={basicId}
          required
        />
      ) : (
        <input type="hidden" name="componentId" value={basicId} />
      )}
      <FieldRow>
        <TextInput
          name="amount"
          label={`${amountLabel} (${currency})`}
          inputMode="decimal"
          dir="ltr"
          required
        />
        <TextInput
          name="effectiveFrom"
          type="date"
          label={t('admin.salary.from')}
          defaultValue={today()}
          required
        />
      </FieldRow>
    </>
  );
};

const PanelButtons = ({ t, submit }: { readonly t: Translate; readonly submit: string }) => (
  <div className="flex flex-wrap justify-end gap-2">
    <PanelCancel label={t('admin.confirmDelete.cancel')} />
    <Button type="submit" size="sm">
      {submit}
    </Button>
  </div>
);

/** "Set salary" for one person who has none yet. */
export const SetSalaryPanel = (props: PanelProps): ReactNode => {
  const { t, employmentId, who, plans, components, back } = props;
  const { plan, basic } = payBasis(plans, components);
  if (plan === undefined || basic === undefined) return null;
  return (
    <SidePanel
      label={t('admin.salaryPanel.set')}
      title={`${t('admin.salaryPanel.setTitle')}: ${who}`}
      variant="default"
      closeLabel={t('admin.confirmDelete.cancel')}
    >
      <form action={assignSalary} className="flex flex-col gap-4">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="employmentId" value={employmentId} />
        <AmountFields
          {...props}
          basicId={basic.componentId}
          currency={plan.defaultCurrencyCode}
          itemLabel={t('admin.salary.element')}
          amountLabel={t('admin.salary.amount')}
        />
        {props.grades === undefined || props.grades.length === 0 ? null : (
          <SelectInput
            name="payGradeId"
            label={t('admin.grade.inGrade')}
            choices={props.grades.map((grade) => ({
              value: grade.payGradeId,
              label: gradeLabel(grade, props.language),
            }))}
            placeholder={t('admin.grade.noGrade')}
          />
        )}
        <p className="text-xs text-muted-foreground">{t('admin.salaryPanel.setNote')}</p>
        <PanelButtons t={t} submit={t('admin.salary.submit')} />
      </form>
    </SidePanel>
  );
};

/** "Raise or change salary": a new amount from a date, with why; approved like any pay change. */
export const RaiseSalaryPanel = (props: PanelProps): ReactNode => {
  const { t, employmentId, who, plans, components, back } = props;
  const { plan, basic } = payBasis(plans, components);
  if (plan === undefined || basic === undefined) return null;
  return (
    <SidePanel
      label={t('admin.salaryPanel.raise')}
      title={`${t('admin.salaryPanel.raise')}: ${who}`}
      variant="default"
      closeLabel={t('admin.confirmDelete.cancel')}
    >
      <form action={recordAdjustment} className="flex flex-col gap-4">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="employmentId" value={employmentId} />
        <AmountFields
          {...props}
          basicId={basic.componentId}
          currency={plan.defaultCurrencyCode}
          itemLabel={t('admin.adjustment.what')}
          amountLabel={t('admin.adjustment.newAmount')}
        />
        <SelectInput
          name="reason"
          label={t('admin.adjustment.reason')}
          choices={ADJUSTMENT_REASONS.map((reason) => ({
            value: reason,
            label: t(`admin.adjustment.reasons.${reason}`),
          }))}
          required
          placeholder={t('admin.form.choose')}
        />
        <TextAreaInput name="note" label={t('admin.adjustment.note')} required />
        <p className="text-xs text-muted-foreground">{t('admin.salaryPanel.raiseNote')}</p>
        <PanelButtons t={t} submit={t('admin.adjustment.submit')} />
      </form>
    </SidePanel>
  );
};

interface JobPayProps {
  readonly t: Translate;
  readonly language: string;
  readonly job: { readonly employmentId: string; readonly label: string };
  readonly titled: boolean;
  readonly history: SalaryHistory | undefined;
  readonly plans: readonly CompensationPlanView[];
  readonly components: readonly CompensationComponentView[];
  readonly reader: SessionProfile | undefined;
  readonly back: string;
  readonly grades?: readonly PayGradeView[] | undefined;
}

/** One job's history and its one action: Set salary with none yet, Raise or change after. */
const JobPay = ({ t, language, job, titled, history, ...rest }: JobPayProps): ReactNode => {
  const { plans, components, reader, back, grades } = rest;
  const hasSalary = (history?.lines.length ?? 0) > 0;
  const panel = { t, language, employmentId: job.employmentId, who: job.label, plans, grades };
  const action = hasSalary
    ? holds(reader, 'compensation.adjust') && (
        <RaiseSalaryPanel {...panel} components={components} back={back} />
      )
    : holds(reader, 'compensation.manage') && (
        <SetSalaryPanel {...panel} components={components} back={back} />
      );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {titled ? <h3 className="font-semibold">{job.label}</h3> : <span />}
        {action}
      </div>
      {history === undefined ? (
        <p className="text-sm text-muted-foreground">{t('admin.salaryHistory.unavailable')}</p>
      ) : (
        <SalaryHistoryTable {...{ t, language, history, components }} />
      )}
    </div>
  );
};

/** The Pay section of a person's page: each job's salary history and its one action. */
export const PersonPaySection = ({
  jobs,
  histories,
  ...rest
}: Omit<JobPayProps, 'job' | 'titled' | 'history'> & {
  readonly jobs: readonly { readonly employmentId: string; readonly label: string }[];
  readonly histories: ReadonlyMap<string, SalaryHistory | undefined>;
}): ReactNode => {
  if (!holds(rest.reader, SALARY_READ) || jobs.length === 0) return null;
  return (
    <section className="work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-bold">{rest.t('admin.salaryHistory.title')}</h2>
      {jobs.map((job) => (
        <JobPay
          key={job.employmentId}
          {...rest}
          job={job}
          titled={jobs.length > 1}
          history={histories.get(job.employmentId)}
        />
      ))}
    </section>
  );
};

const CELL = 'px-3 py-2.5 text-start align-top';

/**
 * "Employees without pay" (owner test 20 Dec 2026): the people with a job and no salary yet, each
 * with its own "Set salary". The Overview's card of the same name opens this list.
 */
export const WithoutPayList = ({
  t,
  language,
  jobs,
  paid,
  plans,
  components,
  reader,
  grades,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly jobs: readonly { readonly value: string; readonly label: string }[];
  readonly paid: ReadonlySet<string>;
  readonly grades?: readonly PayGradeView[] | undefined;
  readonly plans: readonly CompensationPlanView[];
  readonly components: readonly CompensationComponentView[];
  readonly reader: SessionProfile | undefined;
}): ReactNode => {
  const without = jobs.filter((job) => !paid.has(job.value));
  const back = `/compensation?view=salaries&lang=${language}#without-pay`;
  const canSet = holds(reader, 'compensation.manage');
  return (
    <section
      id="without-pay"
      className="work-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
    >
      <h2 className="font-display text-lg font-bold">
        {t('admin.compensationView.without')} ({without.length})
      </h2>
      {without.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.salaryPanel.everyonePaid')}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-sm">
            <tbody>
              {without.map((job) => (
                <tr key={job.value} className="border-t border-border first:border-t-0">
                  <td className={CELL}>{job.label}</td>
                  <td className={`${CELL} text-end`}>
                    {canSet ? (
                      <SetSalaryPanel
                        {...{ t, language, plans, components, back, grades }}
                        employmentId={job.value}
                        who={job.label}
                      />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
