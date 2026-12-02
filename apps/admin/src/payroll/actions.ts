'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, bilingual, optionalNumber, optionalText, segment, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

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

  const next = payrollRunId === undefined ? undefined : runPage(payrollRunId, text(form, 'lang'));
  return finish(outcome, back, 'admin.result.payrollCalculated', next);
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

/** Minor units from an amount typed in major units, at the group's currency exponent. */
const minorOf = (form: FormData): string | undefined => {
  const amount = optionalText(form, 'amount');
  const exponent = optionalNumber(form, 'currencyExponent') ?? 2;
  if (amount === undefined || !/^\d+(\.\d+)?$/.test(amount)) return undefined;
  const [whole = '0', fraction = ''] = amount.split('.');
  if (fraction.length > exponent) return undefined;
  return (
    BigInt(whole) * 10n ** BigInt(exponent) +
    BigInt(fraction.padEnd(exponent, '0') || '0')
  ).toString();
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
  const amountMinor = minorOf(form);
  if (amountMinor === undefined) return { ok: false, key: 'admin.payrollDeduction.amountRequired' };
  const fixedAmount = {
    amountMinor,
    currencyCode: text(form, 'currencyCode'),
    currencyExponent: optionalNumber(form, 'currencyExponent') ?? 2,
  };
  return { ok: true, body: { basis: 'fixed_amount', fixedAmount } };
};

/** A deduction every member of a payroll group has taken, such as union dues or a loan repayment. */
export const defineDeduction = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const measure = measureOf(form);
  if (!measure.ok) return refuse(back, measure.key);
  const source = text(form, 'deductionSource') || 'voluntary';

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
