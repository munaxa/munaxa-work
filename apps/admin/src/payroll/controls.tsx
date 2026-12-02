import type { ReactNode } from 'react';
import { Inline } from '@munaxa/ui';
import type {
  PayrollExceptionView,
  PayrollGroupView,
  PayrollPeriodView,
  PayrollRunView,
} from '@work/payroll/contracts';

import {
  BilingualInput,
  FieldRow,
  FormCard,
  InlineAction,
  SelectInput,
  TextInput,
} from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import {
  approvePayrollRun,
  calculatePayroll,
  defineDeduction,
  finalizePayrollRun,
  reversePayrollRun,
} from './actions';
import { PayrollSection } from './frame';
import { day } from './exact';
import { actionsFor, withheldBecause } from './lifecycle';
import type { Language, Translate } from './locale';
import type { Listing } from './api';

/**
 * The payroll controls: calculate a period, then approve, finalize or reverse the run (F26).
 *
 * **Offered by permission and by the run's state, decided by Payroll.** A button shows only to a
 * person holding the operation's permission, and only when `actionsFor` says the run's state allows
 * it; Payroll refuses self-approval, a stale or incomplete run and a finalized one regardless, and
 * its refusal comes back in words.
 */

const CALCULATE = 'payroll.calculate';
const APPROVE = 'payroll.approve';
const FINALIZE = 'payroll.finalize';
const REVERSE = 'payroll.reverse';
const MANAGE = 'payroll.manage';

/** Currencies whose minor unit is a thousandth (ADR-0061); everything else here is a hundredth. */
const THOUSANDTHS = new Set(['JOD', 'KWD', 'BHD', 'OMR', 'TND', 'LYD', 'IQD']);

export const exponentOf = (currencyCode: string): number => (THOUSANDTHS.has(currencyCode) ? 3 : 2);

/** "Run payroll": one Calculate button per open period. */
export const RunPayrollSection = ({
  t,
  language,
  periods,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly periods: Listing<PayrollPeriodView> | undefined;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  if (!holds(profile, CALCULATE)) return null;
  const open = (periods?.items ?? []).filter((period) => period.status === 'open');
  if (open.length === 0) return null;
  const back = `/payroll?lang=${language}`;

  return (
    <PayrollSection
      title={t('admin.payrollRun.runTitle')}
      description={t('admin.payrollRun.runLead')}
    >
      <ul className="flex flex-col gap-3">
        {open.map((period) => (
          <li key={period.payrollPeriodId} className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              <bdi>{period.code}</bdi> · <bdi>{day(period.periodStart)}</bdi> –{' '}
              <bdi>{day(period.periodEnd)}</bdi>
            </span>
            <InlineAction
              action={calculatePayroll}
              back={back}
              fields={{ payrollPeriodId: period.payrollPeriodId, lang: language }}
              label={t('admin.payrollRun.calculate')}
              variant="default"
            />
          </li>
        ))}
      </ul>
    </PayrollSection>
  );
};

const REVERSAL_REASONS = ['incorrect-input', 'missing-employee', 'wrong-period', 'other'] as const;

interface RunActionsProps {
  readonly t: Translate;
  readonly language: Language;
  readonly run: PayrollRunView;
  readonly exceptions: readonly PayrollExceptionView[];
  readonly profile: SessionProfile | undefined;
}

interface Offer {
  readonly key: string;
  readonly action: (form: FormData) => Promise<void>;
  readonly label: string;
  readonly primary: boolean;
}

/** The buttons this run's state allows and this person holds the permission for, in order. */
const offersFor = ({ t, run, exceptions, profile }: RunActionsProps): readonly Offer[] => {
  const permitted = actionsFor(run, exceptions);
  const offers: Offer[] = [];
  if (permitted.has('calculate') && holds(profile, CALCULATE)) {
    offers.push({
      key: 'calculate',
      action: calculatePayroll,
      label: t('admin.payrollRun.recalculate'),
      primary: false,
    });
  }
  if (permitted.has('approve') && run.approvedAt === undefined && holds(profile, APPROVE)) {
    offers.push({
      key: 'approve',
      action: approvePayrollRun,
      label: t('admin.payrollRun.approve'),
      primary: true,
    });
  }
  if (permitted.has('finalize') && holds(profile, FINALIZE)) {
    offers.push({
      key: 'finalize',
      action: finalizePayrollRun,
      label: t('admin.payrollRun.finalize'),
      primary: true,
    });
  }
  return offers;
};

const ReverseForm = ({
  t,
  run,
  back,
}: {
  readonly t: Translate;
  readonly run: PayrollRunView;
  readonly back: string;
}): ReactNode => (
  <FormCard
    title={t('admin.payrollRun.reverseTitle')}
    description={t('admin.payrollRun.reverseLead')}
    action={reversePayrollRun}
    back={back}
    submitLabel={t('admin.payrollRun.reverse')}
  >
    <input type="hidden" name="payrollRunId" value={run.payrollRunId} />
    <SelectInput
      name="reasonCode"
      label={t('admin.payrollRun.reason')}
      required
      choices={REVERSAL_REASONS.map((value) => ({
        value,
        label: t(`admin.payrollRun.reasons.${value}`),
      }))}
    />
  </FormCard>
);

/** What can be done to this run now, by this person. */
export const RunActions = (props: RunActionsProps): ReactNode => {
  const { t, language, run, exceptions, profile } = props;
  const back = `/payroll/runs/${encodeURIComponent(run.payrollRunId)}?lang=${language}`;
  const offers = offersFor(props);
  const reverse = actionsFor(run, exceptions).has('reverse') && holds(profile, REVERSE);
  const withheld = withheldBecause(run, exceptions);

  if (offers.length === 0 && !reverse && withheld === undefined) return null;

  return (
    <PayrollSection title={t('admin.payrollRun.actionsTitle')}>
      {withheld === undefined ? null : (
        <p className="text-sm text-muted-foreground">{t(withheld)}</p>
      )}
      <Inline gap={2} wrap>
        {offers.map((offer) => (
          <InlineAction
            key={offer.key}
            action={offer.action}
            back={back}
            fields={{
              payrollRunId: run.payrollRunId,
              payrollPeriodId: run.payrollPeriodId,
              lang: language,
            }}
            label={offer.label}
            variant={offer.primary ? 'default' : 'outline'}
          />
        ))}
      </Inline>
      {reverse ? <ReverseForm t={t} run={run} back={back} /> : null}
    </PayrollSection>
  );
};

const SOURCES = ['voluntary', 'loan_advance', 'benefit', 'payroll_adjustment'] as const;

/** How much: a fixed amount in the group's currency, or a percentage of gross pay. */
const MeasureFields = ({
  t,
  currencyCode,
}: {
  readonly t: Translate;
  readonly currencyCode: string;
}): ReactNode => (
  <FieldRow>
    <TextInput
      name="amount"
      label={`${t('admin.payrollDeduction.amount')} (${currencyCode})`}
      hint={t('admin.payrollDeduction.amountHint')}
      inputMode="decimal"
      dir="ltr"
    />
    <TextInput
      name="percent"
      label={t('admin.payrollDeduction.percent')}
      hint={t('admin.payrollDeduction.percentHint')}
      inputMode="decimal"
      dir="ltr"
    />
  </FieldRow>
);

const DeductionFields = ({
  t,
  language,
  currencyCode,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly currencyCode: string;
}): ReactNode => (
  <>
    <FieldRow>
      <BilingualInput
        name="name"
        label={t('admin.payrollDeduction.name')}
        language={language}
        required
      />
      <TextInput
        name="code"
        label={t('admin.payrollDeduction.code')}
        hint={t('admin.payrollDeduction.codeHint')}
        required
        dir="ltr"
      />
    </FieldRow>
    <FieldRow>
      <SelectInput
        name="deductionSource"
        label={t('admin.payrollDeduction.source')}
        required
        choices={SOURCES.map((value) => ({
          value,
          label: t(`admin.payrollDeduction.sources.${value}`),
        }))}
      />
      <SelectInput
        name="basis"
        label={t('admin.payrollDeduction.basis')}
        required
        choices={[
          { value: 'fixed_amount', label: t('admin.payrollDeduction.fixed') },
          { value: 'basis_points_of_gross', label: t('admin.payrollDeduction.percentOfGross') },
        ]}
      />
    </FieldRow>
    <MeasureFields t={t} currencyCode={currencyCode} />
  </>
);

/** Adding a deduction everyone in the payroll group has taken, such as union dues. */
export const DeductionForm = ({
  t,
  language,
  group,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly group: PayrollGroupView | undefined;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  if (group === undefined || !holds(profile, MANAGE)) return null;
  const currencyCode = group.permittedCurrencies[0] ?? 'JOD';

  return (
    <FormCard
      title={t('admin.payrollDeduction.title')}
      description={t('admin.payrollDeduction.lead')}
      action={defineDeduction}
      back={`/payroll?lang=${language}`}
      submitLabel={t('admin.payrollDeduction.save')}
    >
      <input type="hidden" name="payrollGroupId" value={group.payrollGroupId} />
      <input type="hidden" name="currencyCode" value={currencyCode} />
      <input type="hidden" name="currencyExponent" value={String(exponentOf(currencyCode))} />
      <DeductionFields t={t} language={language} currencyCode={currencyCode} />
    </FormCard>
  );
};
