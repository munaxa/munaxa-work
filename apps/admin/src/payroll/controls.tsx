import type { ReactNode } from 'react';
import { Inline } from '@munaxa/ui';
import type {
  PayrollExceptionView,
  PayrollPeriodView,
  PayrollRunReviewView,
  PayrollRunView,
} from '@work/payroll/contracts';

import { FormCard, InlineAction, SelectInput } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import {
  approvePayrollRun,
  calculatePayroll,
  finalizePayrollRun,
  reversePayrollRun,
} from './actions';
import { PayrollSection } from './frame';
import { day } from './exact';
import { actionsFor, withheldBecause } from './lifecycle';
import { ApproveWithReview } from './review';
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

export { exponentOf } from './currency';

/** "Run payroll": one Calculate button per open period. */
export const RunPayrollSection = ({
  t,
  language,
  periods,
  runs,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly periods: Listing<PayrollPeriodView> | undefined;
  /** A period that already has a run waiting opens it rather than offering a second (9 Dec). */
  readonly runs?: Listing<PayrollRunView> | undefined;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  if (!holds(profile, CALCULATE)) return null;
  const waiting = (periodId: string): PayrollRunView | undefined =>
    runs?.items.find((run) => run.payrollPeriodId === periodId && WAITING_RUN.has(run.status));
  const open = (periods?.items ?? []).filter((period) => period.status === 'open');
  if (open.length === 0) return null;
  const back = `/payroll?view=runs&lang=${language}`;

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
            <PeriodRunAction
              t={t}
              language={language}
              back={back}
              periodId={period.payrollPeriodId}
              run={waiting(period.payrollPeriodId)}
            />
          </li>
        ))}
      </ul>
    </PayrollSection>
  );
};

const WAITING_RUN: ReadonlySet<string> = new Set(['calculated', 'stale', 'approved']);

const PeriodRunAction = ({
  t,
  language,
  back,
  periodId,
  run,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly periodId: string;
  readonly run: PayrollRunView | undefined;
}): ReactNode =>
  run === undefined ? (
    <InlineAction
      action={calculatePayroll}
      back={back}
      fields={{ payrollPeriodId: periodId, lang: language }}
      label={t('admin.payrollRun.calculate')}
      variant="default"
    />
  ) : (
    <a
      href={`/payroll/runs/${encodeURIComponent(run.payrollRunId)}?lang=${language}`}
      className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm font-medium underline-offset-4 hover:underline"
    >
      {t('admin.payrollRun.openWaiting')}
    </a>
  );

const REVERSAL_REASONS = ['incorrect-input', 'missing-employee', 'wrong-period', 'other'] as const;

interface RunActionsProps {
  readonly t: Translate;
  readonly language: Language;
  readonly run: PayrollRunView;
  readonly exceptions: readonly PayrollExceptionView[];
  readonly profile: SessionProfile | undefined;
  /** Points to review before approving; with any, approving needs the review form. */
  readonly review?: PayrollRunReviewView | undefined;
}

/** Whether approving goes through the review form rather than one button. */
const needsReview = (review: PayrollRunReviewView | undefined): review is PayrollRunReviewView =>
  review !== undefined && review.items.length > 0;

interface Offer {
  readonly key: string;
  readonly action: (form: FormData) => Promise<void>;
  readonly label: string;
  readonly primary: boolean;
}

/** The buttons this run's state allows and this person holds the permission for, in order. */
const offersFor = ({ t, run, exceptions, profile, review }: RunActionsProps): readonly Offer[] => {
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
  if (
    permitted.has('approve') &&
    run.approvedAt === undefined &&
    holds(profile, APPROVE) &&
    !needsReview(review)
  ) {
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

/** Whether this person approves this run now, through the review form. */
const approvesThroughReview = ({ run, exceptions, profile, review }: RunActionsProps): boolean =>
  needsReview(review) &&
  actionsFor(run, exceptions).has('approve') &&
  run.approvedAt === undefined &&
  holds(profile, APPROVE);

/** What can be done to this run now, by this person. */
export const RunActions = (props: RunActionsProps): ReactNode => {
  const { t, language, run, exceptions, profile, review } = props;
  const back = `/payroll/runs/${encodeURIComponent(run.payrollRunId)}?lang=${language}`;
  const offers = offersFor(props);
  const reverse = actionsFor(run, exceptions).has('reverse') && holds(profile, REVERSE);
  const withheld = withheldBecause(run, exceptions);
  const reviewForm = approvesThroughReview(props);

  if (offers.length === 0 && !reverse && !reviewForm && withheld === undefined) return null;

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
      {reviewForm && review !== undefined ? (
        <ApproveWithReview t={t} language={language} run={run} review={review} back={back} />
      ) : null}
      {reverse ? <ReverseForm t={t} run={run} back={back} /> : null}
    </PayrollSection>
  );
};

export { DeductionForm } from './deduction-form';
