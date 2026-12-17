import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type {
  CompensationChangeView,
  CompensationComponentView,
  CompensationPlanView,
  RecurringCompensationView,
  ImportBatchView,
  PayGradeView,
  PayScaleView,
  SalaryStepView,
  SalaryStructureView,
} from '@work/compensation/contracts';

import { textIn, type Language } from './locale';
import { ComponentChange, PlanChange } from './change-forms';
import { Empty, dayIn, instant, money, short, type Translate } from './sections';

/**
 * The configuration half of the compensation screen: plans, structures, grades, scales, steps,
 * components, imports — and the boundaries.
 *
 * **Every table here starts empty and stays empty until somebody configures it.** There is no
 * seeded plan, no suggested component set and no starter grade structure. A tenant that has
 * configured nothing sees "nothing configured yet" everywhere, which is the honest answer.
 *
 * **A code is rendered, never translated.** A component code, a payroll-treatment code and a
 * progression model are the customer's or a country pack's values, so the screen shows what was
 * stored rather than looking it up in a list this product ships.
 */

interface SectionProps {
  readonly t: Translate;
  readonly language: Language;
}

/** A treatment code in the words the add forms use, where there are some; else as stored. */
export const treatmentWords = (admin: Translate | undefined, code: string): string => {
  const keys: Readonly<Record<string, string>> = {
    'jo.fixed_allowance': 'admin.allowance.treatments.jo_fixed_allowance',
    'jo.site_allowance': 'admin.allowance.treatments.jo_site_allowance',
    'jo.variable_bonus': 'admin.bonus.treatments.variable',
    'jo.annual_grant': 'admin.bonus.treatments.annual',
  };
  const key = keys[code];
  return admin === undefined || key === undefined ? code : admin(key);
};

/** "Change" on each row, for a person who may (owner test 17 Dec 2026). */
export interface ChangeProps {
  readonly admin: Translate;
  readonly back: string;
}

/**
 * A stored value in plain words (owner, 17 Dec 2026: no "fixed_amount" or "half-up" on screen). A
 * value the catalogue does not know is shown as stored, underscores as spaces.
 */
export const plain = (t: Translate, group: string, value: string): string => {
  const key = `compensation.plain.${group}.${value}`;
  const found = t(key);
  return found === key ? value.replaceAll('_', ' ') : found;
};

export const PlansSection = ({
  t,
  language,
  plans,
  change,
}: SectionProps & {
  readonly plans: readonly CompensationPlanView[];
  readonly change?: ChangeProps | undefined;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{t('compensation.label.plans')}</h2>

    {plans.length === 0 ? (
      <Empty t={t} />
    ) : (
      <table className="w-full text-start text-sm">
        <thead className="opacity-70">
          <tr>
            <th className="text-start">{t('compensation.label.code')}</th>
            <th className="text-start">{t('compensation.label.name')}</th>
            <th className="text-start">{t('compensation.label.version')}</th>
            <th className="text-start">{t('compensation.label.status')}</th>
            <th className="text-start">{t('compensation.label.currency')}</th>
            {change === undefined ? null : <th className="text-start" />}
          </tr>
        </thead>
        <tbody>
          {plans.map((plan) => (
            <tr key={plan.compensationPlanId}>
              <td>{plan.code}</td>
              <td>{textIn(plan.name, language)}</td>
              <td>{plan.versionNumber}</td>
              <td>{plain(t, 'status', plan.status)}</td>
              <td>{plan.defaultCurrencyCode}</td>
              {change === undefined ? null : (
                <td>
                  <PlanChange t={change.admin} language={language} back={change.back} plan={plan} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </Card>
);

export const StructuresSection = ({
  t,
  language,
  structures,
  grades,
  scales,
  steps,
}: SectionProps & {
  readonly structures: readonly SalaryStructureView[];
  readonly grades: readonly PayGradeView[];
  readonly scales: readonly PayScaleView[];
  readonly steps: readonly SalaryStepView[];
}): ReactNode => (
  <Card className="flex flex-col gap-4 p-6">
    <h2 className="text-lg font-medium">{t('compensation.label.structures')}</h2>

    {/* Every level is optional. A tenant paying simple salaries configures none of this. */}
    {structures.length === 0 && grades.length === 0 ? (
      <Empty t={t} />
    ) : (
      <>
        <GradeTable t={t} language={language} grades={grades} />
        <ScaleTable t={t} language={language} scales={scales} steps={steps} />
      </>
    )}
  </Card>
);

const GradeTable = ({
  t,
  language,
  grades,
}: SectionProps & { readonly grades: readonly PayGradeView[] }): ReactNode => (
  <table className="w-full text-start text-sm">
    <thead className="opacity-70">
      <tr>
        <th className="text-start">{t('compensation.label.grades')}</th>
        <th className="text-start">{t('compensation.label.minimum')}</th>
        <th className="text-start">{t('compensation.label.midpoint')}</th>
        <th className="text-start">{t('compensation.label.maximum')}</th>
        <th className="text-start">{t('compensation.label.effectiveFrom')}</th>
      </tr>
    </thead>
    <tbody>
      {grades.map((grade) => (
        <tr key={grade.payGradeId}>
          <td>{textIn(grade.name, language)}</td>
          <td>{money(grade.range.minimum)}</td>
          <td>{money(grade.range.midpoint)}</td>
          <td>{money(grade.range.maximum)}</td>
          <td>{dayIn(grade.effectiveFrom, language)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const ScaleTable = ({
  t,
  language,
  scales,
  steps,
}: SectionProps & {
  readonly scales: readonly PayScaleView[];
  readonly steps: readonly SalaryStepView[];
}): ReactNode => (
  <table className="w-full text-start text-sm">
    <thead className="opacity-70">
      <tr>
        <th className="text-start">{t('compensation.label.scales')}</th>
        <th className="text-start">{t('compensation.label.progressionModel')}</th>
        <th className="text-start">{t('compensation.label.steps')}</th>
        <th className="text-start">{t('compensation.label.amount')}</th>
      </tr>
    </thead>
    <tbody>
      {scales.map((scale) => (
        <tr key={scale.payScaleId}>
          <td>{textIn(scale.name, language)}</td>
          {/* Stored and never acted on: nothing here moves anybody between steps. */}
          <td>{plain(t, 'progression', scale.progressionModel)}</td>
          <td>—</td>
          <td>—</td>
        </tr>
      ))}
      {steps.map((step) => (
        <tr key={step.salaryStepId}>
          <td>—</td>
          <td>—</td>
          <td>{step.stepNumber}</td>
          <td>{money(step.amount)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

export const ComponentsSection = ({
  t,
  language,
  components,
  change,
}: SectionProps & {
  readonly components: readonly CompensationComponentView[];
  readonly change?: ChangeProps | undefined;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{t('compensation.label.components')}</h2>

    {components.length === 0 ? (
      <Empty t={t} />
    ) : (
      <table className="w-full text-start text-sm">
        <thead className="opacity-70">
          <tr>
            <th className="text-start">{t('compensation.label.code')}</th>
            <th className="text-start">{t('compensation.label.name')}</th>
            <th className="text-start">{t('compensation.label.kind')}</th>
            <th className="text-start">{t('compensation.label.basis')}</th>
            <th className="text-start">{t('compensation.label.rounding')}</th>
            <th className="text-start">{t('compensation.label.treatment')}</th>
            {change === undefined ? null : <th className="text-start" />}
          </tr>
        </thead>
        <tbody>
          {components.map((component) => (
            <tr key={component.componentId}>
              <td>{component.code}</td>
              <td>{textIn(component.name, language)}</td>
              <td>{plain(t, 'kind', component.kind)}</td>
              <td>{plain(t, 'basis', component.calculationBasis)}</td>
              <td>{plain(t, 'rounding', component.roundingMode)}</td>
              {/* Rendered, never interpreted. What it means for tax is Payroll's country pack's. */}
              <td>{treatmentWords(change?.admin, component.payrollTreatmentCode)}</td>
              {change === undefined ? null : (
                <td>
                  <ComponentChange
                    t={change.admin}
                    language={language}
                    back={change.back}
                    component={component}
                  />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </Card>
);

export const ImportsSection = ({
  t,
  language,
  imports,
}: SectionProps & { readonly imports: readonly ImportBatchView[] }): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{t('compensation.label.imports')}</h2>

    {imports.length === 0 ? (
      <Empty t={t} />
    ) : (
      <table className="w-full text-start text-sm">
        <thead className="opacity-70">
          <tr>
            <th className="text-start">{t('compensation.label.source')}</th>
            <th className="text-start">{t('compensation.label.submittedAt')}</th>
            <th className="text-start">{t('compensation.label.rowsSubmitted')}</th>
            <th className="text-start">{t('compensation.label.rowsCreated')}</th>
            <th className="text-start">{t('compensation.label.rowsSkipped')}</th>
            <th className="text-start">{t('compensation.label.rowsFailed')}</th>
          </tr>
        </thead>
        <tbody>
          {imports.map((batch) => (
            <tr key={batch.importBatchId}>
              <td>{plain(t, 'source', batch.source)}</td>
              <td>{instant(batch.submittedAt, language)}</td>
              <td>{batch.rowsSubmitted}</td>
              <td>{batch.rowsCreated}</td>
              {/* The count that demonstrates idempotency rather than merely claiming it. */}
              <td>{batch.rowsSkipped}</td>
              <td>{batch.rowsFailed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
    <p className="text-xs opacity-60">{short(imports[0]?.importBatchId)}</p>
  </Card>
);

/**
 * One employment's change log, and what is scheduled for it.
 *
 * Scoped to an employment rather than to the tenant, because that is how the module publishes it:
 * "why is this number what it is" is a question about a person, and a tenant-wide change feed would
 * be a different and much broader disclosure.
 */
export const HistorySection = ({
  t,
  language,
  history,
  future,
  names,
  actors,
}: SectionProps & {
  readonly history: readonly CompensationChangeView[];
  readonly future: readonly RecurringCompensationView[];
  /** Employment to "Name (EMP-…)", where the reader may see the person (17 Dec 2026). */
  readonly names?: ReadonlyMap<string, string>;
  /** `user:<id>` to the person's name, for who decided. */
  readonly actors?: ReadonlyMap<string, string>;
}): ReactNode => (
  <Card className="flex flex-col gap-4 p-6">
    <h2 className="text-lg font-medium">{t('compensation.label.history')}</h2>

    {history.length === 0 ? (
      <Empty t={t} />
    ) : (
      <table className="w-full text-start text-sm">
        <thead className="opacity-70">
          <tr>
            <th className="text-start">{t('compensation.label.employment')}</th>
            <th className="text-start">{t('compensation.label.kind')}</th>
            <th className="text-start">{t('compensation.label.effectiveFrom')}</th>
            <th className="text-start">{t('compensation.label.recorded')}</th>
            <th className="text-start">{t('compensation.label.decidedBy')}</th>
          </tr>
        </thead>
        <tbody>
          {history.map((change) => (
            <tr key={change.changeId}>
              <td>{names?.get(change.employmentId) ?? short(change.employmentId)}</td>
              <td>{plain(t, 'change', change.changeKind)}</td>
              <td>
                {change.effectiveFrom === undefined ? '—' : dayIn(change.effectiveFrom, language)}
              </td>
              <td>{instant(change.recordedAt, language)}</td>
              <td>{actors?.get(change.actor) ?? change.actor}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}

    <h3 className="text-base font-medium">{t('compensation.label.future')}</h3>

    <FutureTable t={t} language={language} future={future} />
  </Card>
);

/** What is scheduled and not yet effective. Visible before it takes effect, deliberately. */
const FutureTable = ({
  t,
  language,
  future,
}: SectionProps & { readonly future: readonly RecurringCompensationView[] }): ReactNode =>
  future.length === 0 ? (
    <Empty t={t} />
  ) : (
    <table className="w-full text-start text-sm">
      <thead className="opacity-70">
        <tr>
          <th className="text-start">{t('compensation.label.component')}</th>
          <th className="text-start">{t('compensation.label.amount')}</th>
          <th className="text-start">{t('compensation.label.effectiveFrom')}</th>
        </tr>
      </thead>
      <tbody>
        {future.map((record) => (
          <tr key={record.recurringId}>
            <td>{record.componentCode}</td>
            <td>{money(record.amount)}</td>
            <td>{dayIn(record.effectiveFrom, language)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
