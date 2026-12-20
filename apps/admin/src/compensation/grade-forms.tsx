import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type {
  CompensationPlanView,
  MoneyAmountView,
  PayGradeView,
  SalaryStepView,
} from '@work/compensation/contracts';

import { FieldRow, TextInput } from '../shell/form-kit';
import { PanelCancel, SidePanel } from '../shell/side-panel';

import { defineGrade, defineGradeStep } from './grade-actions';

/**
 * Settings > Pay > Salary grades (owner test 20 Dec 2026, "Build grade forms"): each grade is a
 * salary range, lowest to highest, with its steps if it has any. "Add a grade" and each grade's
 * "Add a step" open side panels. When a salary is set in a grade, Compensation refuses an amount
 * outside the range, and the Set salary panel shows the ranges so HR sees them first.
 */

type Translate = (key: string) => string;

const CELL = 'px-3 py-2.5 text-start align-top';

const today = (): string => new Date().toISOString().slice(0, 10);

const money = (amount: MoneyAmountView): string =>
  `${amount.amount.replace(/\B(?=(\d{3})+(?!\d))/gu, ',')} ${amount.currencyCode}`;

export const gradeLabel = (grade: PayGradeView, language: string): string =>
  `${language === 'ar' ? grade.name.ar : grade.name.en} (${money(grade.range.minimum)} – ${money(grade.range.maximum)})`;

const Buttons = ({ t }: { readonly t: Translate }) => (
  <div className="flex flex-wrap justify-end gap-2">
    <PanelCancel label={t('admin.confirmDelete.cancel')} />
    <Button type="submit" size="sm">
      {t('admin.grade.save')}
    </Button>
  </div>
);

const AddGrade = ({
  t,
  currency,
  back,
}: {
  readonly t: Translate;
  readonly currency: string;
  readonly back: string;
}): ReactNode => (
  <SidePanel
    label={`+ ${t('admin.grade.add')}`}
    title={t('admin.grade.add')}
    variant="default"
    closeLabel={t('admin.confirmDelete.cancel')}
  >
    <form action={defineGrade} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="currencyCode" value={currency} />
      <FieldRow>
        <TextInput name="nameEn" label={t('admin.grade.nameEn')} required />
        <TextInput name="nameAr" label={t('admin.grade.nameAr')} dir="rtl" />
      </FieldRow>
      <FieldRow>
        <TextInput
          name="minimum"
          label={`${t('admin.grade.minimum')} (${currency})`}
          inputMode="decimal"
          dir="ltr"
          required
        />
        <TextInput
          name="maximum"
          label={`${t('admin.grade.maximum')} (${currency})`}
          inputMode="decimal"
          dir="ltr"
          required
        />
      </FieldRow>
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.salary.from')}
        defaultValue={today()}
        required
      />
      <p className="text-xs text-muted-foreground">{t('admin.grade.note')}</p>
      <Buttons t={t} />
    </form>
  </SidePanel>
);

const AddStep = ({
  t,
  grade,
  next,
  currency,
  back,
  language,
}: {
  readonly t: Translate;
  readonly grade: PayGradeView;
  readonly next: number;
  readonly currency: string;
  readonly back: string;
  readonly language: string;
}): ReactNode => (
  <SidePanel
    label={t('admin.grade.addStep')}
    title={`${t('admin.grade.addStep')}: ${gradeLabel(grade, language)}`}
    variant="default"
    closeLabel={t('admin.confirmDelete.cancel')}
  >
    <form action={defineGradeStep} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="currencyCode" value={currency} />
      <input type="hidden" name="payGradeId" value={grade.payGradeId} />
      <FieldRow>
        <TextInput
          name="stepNumber"
          label={t('admin.grade.stepNumber')}
          inputMode="numeric"
          dir="ltr"
          defaultValue={String(next)}
          required
        />
        <TextInput
          name="amount"
          label={`${t('admin.grade.stepAmount')} (${currency})`}
          inputMode="decimal"
          dir="ltr"
          required
        />
      </FieldRow>
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.salary.from')}
        defaultValue={today()}
        required
      />
      <Buttons t={t} />
    </form>
  </SidePanel>
);

const GradeRow = ({
  t,
  language,
  grade,
  steps,
  change,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly grade: PayGradeView;
  readonly steps: readonly SalaryStepView[];
  readonly change: { readonly currency: string; readonly back: string } | undefined;
}): ReactNode => (
  <tr className="border-t border-border">
    <td className={`${CELL} font-semibold`}>{language === 'ar' ? grade.name.ar : grade.name.en}</td>
    <td className={CELL}>
      <bdi>{money(grade.range.minimum)}</bdi>
    </td>
    <td className={CELL}>
      <bdi>{money(grade.range.maximum)}</bdi>
    </td>
    <td className={CELL}>
      {steps.length === 0
        ? '—'
        : steps.map((step) => (
            <span key={step.salaryStepId} className="block">
              {t('admin.grade.step').replace('{number}', String(step.stepNumber))}:{' '}
              <bdi>{money(step.amount)}</bdi>
            </span>
          ))}
    </td>
    <td className={`${CELL} text-end`}>
      {change === undefined ? null : (
        <AddStep
          {...{ t, grade, language }}
          next={steps.length + 1}
          currency={change.currency}
          back={change.back}
        />
      )}
    </td>
  </tr>
);

const GradeTable = ({
  t,
  language,
  grades,
  steps,
  change,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly grades: readonly PayGradeView[];
  readonly steps: readonly SalaryStepView[];
  readonly change: { readonly currency: string; readonly back: string } | undefined;
}): ReactNode => (
  <div className="overflow-x-auto rounded-xl border border-border">
    <table className="w-full min-w-[40rem] border-collapse text-sm">
      <thead className="bg-muted/60 text-xs font-semibold text-muted-foreground uppercase">
        <tr>
          {(['name', 'minimum', 'maximum', 'steps'] as const).map((column) => (
            <th key={column} scope="col" className={CELL}>
              {t(`admin.grade.column.${column}`)}
            </th>
          ))}
          <th scope="col" className={CELL} />
        </tr>
      </thead>
      <tbody>
        {grades.map((grade) => (
          <GradeRow
            key={grade.payGradeId}
            {...{ t, language, grade, change }}
            steps={steps
              .filter((step) => step.payGradeId === grade.payGradeId)
              .sort((a, b) => a.stepNumber - b.stepNumber)}
          />
        ))}
      </tbody>
    </table>
  </div>
);

export const GradesSection = ({
  t,
  language,
  grades,
  steps,
  plans,
  canChange,
  back,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly grades: readonly PayGradeView[];
  readonly steps: readonly SalaryStepView[];
  readonly plans: readonly CompensationPlanView[];
  readonly canChange: boolean;
  readonly back: string;
}): ReactNode => {
  const plan = plans.find((one) => one.status === 'published' || one.status === 'active');
  const change =
    canChange && plan !== undefined ? { currency: plan.defaultCurrencyCode, back } : undefined;
  return (
    <section className="work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">{t('admin.grade.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('admin.grade.lead')}</p>
        </div>
        {change === undefined ? null : <AddGrade t={t} {...change} />}
      </div>
      {grades.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.grade.none')}</p>
      ) : (
        <GradeTable {...{ t, language, grades, steps, change }} />
      )}
    </section>
  );
};
