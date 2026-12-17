import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { CompensationComponentView, CompensationPlanView } from '@work/compensation/contracts';

import { CancelChange } from '../shell/cancel-change';
import { BilingualInput, SelectInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { ALLOWANCE_TREATMENTS } from './allowance-treatments';
import { amendComponent, renamePlan } from './setup-actions';

/**
 * "Change" on configured pay (owner test 17 Dec 2026: "in pay setup I can't edit the configured
 * data"). A pay item's name and, for allowances and one-time pay, how tax and Social Security treat
 * it; a plan's name. Its code, kind and how it is worked out stay, because pay records name them.
 * Finalized payslips keep what they were calculated with; a change counts from the next run.
 */

/** The treatments each kind may take here, as the add forms offer them. */
const TREATMENTS: Readonly<Record<string, readonly { value: string; key: string }[]>> = {
  allowance: ALLOWANCE_TREATMENTS.map((value) => ({
    value,
    key: `admin.allowance.treatments.${value.replace('.', '_')}`,
  })),
  one_time: [
    { value: 'jo.variable_bonus', key: 'admin.bonus.treatments.variable' },
    { value: 'jo.annual_grant', key: 'admin.bonus.treatments.annual' },
  ],
};

const Opener = ({
  t,
  children,
}: {
  readonly t: Translate;
  readonly children: ReactNode;
}): ReactNode => (
  <details className="text-sm">
    <summary className="cursor-pointer text-primary underline underline-offset-4">
      {t('admin.payChange.change')}
    </summary>
    <div className="mt-3 flex min-w-72 flex-col gap-3 rounded-xl border border-border bg-card p-4">
      {children}
    </div>
  </details>
);

export const ComponentChange = ({
  t,
  language,
  back,
  component,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly component: CompensationComponentView;
}): ReactNode => {
  if (component.status === 'superseded') return null;
  const treatments = TREATMENTS[component.kind] ?? [];
  const known = treatments.some((one) => one.value === component.payrollTreatmentCode);
  return (
    <Opener t={t}>
      <form action={amendComponent} className="flex flex-col gap-3">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="componentId" value={component.componentId} />
        <input type="hidden" name="expectedVersion" value={String(component.version)} />
        <BilingualInput
          name="name"
          label={t('admin.payChange.name')}
          language={language}
          defaultValue={component.name}
        />
        {treatments.length > 0 && known ? (
          <SelectInput
            name="treatment"
            label={t('admin.allowance.treatment')}
            choices={treatments.map((one) => ({ value: one.value, label: t(one.key) }))}
            defaultValue={component.payrollTreatmentCode}
            required
          />
        ) : null}
        <p className="text-xs text-muted-foreground">{t('admin.payChange.fromNextRun')}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm">
            {t('admin.payChange.save')}
          </Button>
          <CancelChange label={t('admin.confirmDelete.cancel')} />
        </div>
      </form>
    </Opener>
  );
};

export const PlanChange = ({
  t,
  language,
  back,
  plan,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly plan: CompensationPlanView;
}): ReactNode =>
  plan.status === 'superseded' ? null : (
    <Opener t={t}>
      <form action={renamePlan} className="flex flex-col gap-3">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="compensationPlanId" value={plan.compensationPlanId} />
        <input type="hidden" name="expectedVersion" value={String(plan.version)} />
        <BilingualInput
          name="name"
          label={t('admin.payChange.name')}
          language={language}
          defaultValue={plan.name}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm">
            {t('admin.payChange.save')}
          </Button>
          <CancelChange label={t('admin.confirmDelete.cancel')} />
        </div>
      </form>
    </Opener>
  );
