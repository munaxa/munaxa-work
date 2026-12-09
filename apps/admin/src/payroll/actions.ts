'use server';

import { apiRead } from '../shell/api-request';
import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, bilingual, optionalNumber, optionalText, segment, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';
import { DEDUCTION_SOURCES, exponentOf, isCurrencyCode, minorUnits } from './currency';

/**
 * What the Payroll screens can do, as the signed-in person (walkthrough 2 Dec, F26).
 *
 * Until these existed nobody could calculate, approve or finalize a payroll from the app, so no
 * payslip could ever be produced. Each is Payroll's own operation behind its own permission —
 * `payroll.calculate`, `payroll.approve`, `payroll.finalize`, `payroll.reverse`, `payroll.manage` —
 * and Payroll decides: it refuses self-approval, a stale run, an incomplete one and a finalized one
 * whatever this screen offered.
 */

/** How many times one press drives a long calculation before handing back. */
const CALCULATION_CALLS = 20;
const BATCHES_PER_CALL = 50;

interface RunCalculated {
  readonly payrollRunId: string;
  readonly complete: boolean;
}

const runPage = (payrollRunId: string, language: string): string =>
  `/payroll/runs/${encodeURIComponent(payrollRunId)}?lang=${language}`;

/**
 * Calculates a period (or recalculates a run), driving Payroll's bounded batches until the whole
 * population is covered or the call budget is spent. A run left incomplete says so on its own page,
 * and pressing again resumes it.
 */
export const calculatePayroll = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const payrollPeriodId = text(form, 'payrollPeriodId');
  let payrollRunId = optionalText(form, 'payrollRunId');
  let outcome: WriteOutcome<RunCalculated> = { kind: 'failed', status: 0 };

  for (let call = 0; call < CALCULATION_CALLS; call += 1) {
    outcome = await apiSend<RunCalculated>('POST', '/payroll/runs/calculation', {
      payrollPeriodId,
      ...(payrollRunId === undefined ? {} : { payrollRunId }),
      maxBatches: BATCHES_PER_CALL,
    });
    if (outcome.kind !== 'ok' || outcome.value === undefined) break;
    payrollRunId = outcome.value.payrollRunId;
    if (outcome.value.complete) break;
  }

  // The month already has a run waiting for a decision (owner test 9 Dec): open that run and say
  // so, rather than a bare refusal. Payroll answers `run_already_open` instead of a second run.
  if (outcome.kind === 'failed' && outcome.detail === 'run_already_open') {
    const open = await openRunOf(payrollPeriodId);
    if (open !== undefined) {
      return refuse(runPage(open, text(form, 'lang')), 'admin.payrollRun.alreadyOpen');
    }
    return refuse(back, 'admin.payrollRun.alreadyOpen');
  }

  const next = payrollRunId === undefined ? undefined : runPage(payrollRunId, text(form, 'lang'));
  return finish(outcome, back, 'admin.result.payrollCalculated', next);
};

const OPEN_STATUSES = new Set(['draft', 'calculating', 'calculated', 'stale', 'approved']);

/** The period's one open run, most recent first as Payroll lists them. */
const openRunOf = async (payrollPeriodId: string): Promise<string | undefined> => {
  const runs = await apiRead<{
    readonly items: readonly {
      readonly payrollRunId: string;
      readonly payrollPeriodId: string;
      readonly status: string;
    }[];
  }>('/payroll/runs?size=100');
  return runs?.items.find(
    (run) => run.payrollPeriodId === payrollPeriodId && OPEN_STATUSES.has(run.status),
  )?.payrollRunId;
};

export const approvePayrollRun = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('POST', `/payroll/runs/${segment(form, 'payrollRunId')}/approval`, {
      ...(optionalText(form, 'comment') === undefined ? {} : { comment: text(form, 'comment') }),
    }),
    backOf(form),
    'admin.result.payrollApproved',
  );

export const finalizePayrollRun = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('POST', `/payroll/runs/${segment(form, 'payrollRunId')}/finalization`),
    backOf(form),
    'admin.result.payrollFinalized',
  );

export const reversePayrollRun = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const reasonCode = text(form, 'reasonCode');
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(reasonCode)) {
    return refuse(back, 'admin.payrollRun.reasonInvalid');
  }
  return finish(
    await apiSend('POST', `/payroll/runs/${segment(form, 'payrollRunId')}/reversal`, {
      reasonCode,
    }),
    back,
    'admin.result.payrollReversed',
  );
};

/** Basis points from a percentage typed by a person ("7.5" is 750). */
const basisPointsOf = (form: FormData): number | undefined => {
  const percent = optionalNumber(form, 'percent');
  return percent === undefined ? undefined : Math.round(percent * 100);
};

/** How the deduction is measured: a fixed amount or a share of gross, or why the form is incomplete. */
const measureOf = (
  form: FormData,
):
  | { readonly ok: true; readonly body: Record<string, unknown> }
  | { readonly ok: false; readonly key: string } => {
  const basis = text(form, 'basis');
  if (basis === 'basis_points_of_gross') {
    const basisPoints = basisPointsOf(form);
    return basisPoints === undefined
      ? { ok: false, key: 'admin.payrollDeduction.percentRequired' }
      : { ok: true, body: { basis, basisPoints } };
  }
  const currencyCode = text(form, 'currencyCode');
  const amountMinor = isCurrencyCode(currencyCode)
    ? minorUnits(optionalText(form, 'amount') ?? '', currencyCode)
    : undefined;
  if (amountMinor === undefined) return { ok: false, key: 'admin.payrollDeduction.amountRequired' };
  const fixedAmount = { amountMinor, currencyCode, currencyExponent: exponentOf(currencyCode) };
  return { ok: true, body: { basis: 'fixed_amount', fixedAmount } };
};

/** A deduction every member of a payroll group has taken, such as union dues or a loan repayment. */
export const defineDeduction = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const measure = measureOf(form);
  if (!measure.ok) return refuse(back, measure.key);
  const source = text(form, 'deductionSource') || 'voluntary';
  if (!(DEDUCTION_SOURCES as readonly string[]).includes(source)) {
    return refuse(back, 'admin.payrollDeduction.sourceUnknown');
  }

  return finish(
    await apiSend('POST', '/payroll/deduction-definitions', {
      payrollGroupId: text(form, 'payrollGroupId'),
      code: text(form, 'code').toLowerCase(),
      name: bilingual(form, 'name'),
      deductionSource: source,
      payrollTreatmentCode: source,
      ...measure.body,
      roundingMode: 'half-up',
      priority: optionalNumber(form, 'priority') ?? 100,
    }),
    back,
    'admin.result.deductionDefined',
  );
};
