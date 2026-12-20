'use server';

import { apiRead } from '../shell/api-request';
import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, bilingual, optionalNumber, optionalText, segment, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';
import { translator } from '../shell/locale';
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

  if (outcome.kind === 'failed' && outcome.detail !== undefined) {
    await refuseByName(outcome.detail, form, back, payrollPeriodId);
  }

  const next = payrollRunId === undefined ? undefined : runPage(payrollRunId, text(form, 'lang'));
  return finish(outcome, back, 'admin.result.payrollCalculated', next);
};

/**
 * A calculation refusal that has its own sentence. The month already has a run waiting for a
 * decision (owner test 9 Dec): open that run and say so. The month was already paid, or the run
 * named is the record of a reversal (independent audit 9 Dec, N-1 and N-2): say what to do instead.
 * Returns only when the refusal has no sentence of its own.
 */
const refuseByName = async (
  reason: string,
  form: FormData,
  back: string,
  payrollPeriodId: string,
): Promise<void> => {
  if (reason === 'run_already_open') {
    const open = await openRunOf(payrollPeriodId);
    await refuse(
      open === undefined ? back : runPage(open, text(form, 'lang')),
      'admin.payrollRun.alreadyOpen',
    );
  }
  const plain = PLAIN_REFUSALS[reason];
  if (plain !== undefined) await refuse(back, plain);
};

/** Calculation refusals that have their own sentence. */
const PLAIN_REFUSALS: Readonly<Record<string, string>> = {
  period_already_paid: 'admin.payrollRun.alreadyPaid',
  run_is_reversal: 'admin.payrollRun.isReversal',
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

/**
 * Approves a run. When the run listed points to review, the form carries that list's digest and a
 * box the approver ticks to say they checked it (independent audit 9 Dec, finding 11): unticked is
 * refused here, and Payroll refuses a digest that no longer matches the run.
 */
export const approvePayrollRun = async (form: FormData): Promise<void> => {
  const reviewDigest = optionalText(form, 'reviewDigest');
  if (reviewDigest !== undefined && optionalText(form, 'reviewed') !== 'on') {
    return refuse(backOf(form), 'admin.payrollRun.reviewTickRequired');
  }
  return finish(
    await apiSend('POST', `/payroll/runs/${segment(form, 'payrollRunId')}/approval`, {
      ...(optionalText(form, 'comment') === undefined ? {} : { comment: text(form, 'comment') }),
      ...(reviewDigest === undefined ? {} : { reviewDigest }),
    }),
    backOf(form),
    'admin.result.payrollApproved',
  );
};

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

/**
 * The kind HR typed (owner test 20 Dec 2026): one of the usual kinds, written in either language,
 * keeps its own treatment; anything else is a voluntary deduction (after tax and social security)
 * that keeps the typed words as its kind.
 */
const kindOf = (typed: string): { readonly source: string; readonly treatment: string } => {
  const words = typed.trim().slice(0, 60);
  const wanted = words.toLowerCase();
  const known = DEDUCTION_SOURCES.find((source) =>
    [
      source,
      ...(['en', 'ar'] as const).map((one) =>
        translator(one)(`admin.payrollDeduction.sources.${source}`),
      ),
    ]
      .map((value) => value.toLowerCase())
      .includes(wanted),
  );
  return known === undefined
    ? // HR's own kind: after tax and SSC (voluntary), its words kept behind `own:` so they never
      // read as a code the calculation acts on (security review 20 Dec, L-2).
      { source: 'voluntary', treatment: words === '' ? '' : `own:${words.replace(/[<>]/gu, '')}` }
    : { source: known, treatment: known };
};

/** A deduction every member of the chosen pay groups has taken, such as union dues. */
export const defineDeduction = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const measure = measureOf(form);
  if (!measure.ok) return refuse(back, measure.key);
  const kind = kindOf(text(form, 'kind') || text(form, 'deductionSource'));
  if (kind.treatment === '') return refuse(back, 'admin.payrollDeduction.sourceUnknown');
  const groups = form
    .getAll('payrollGroupId')
    .filter((one): one is string => typeof one === 'string');
  if (groups.length === 0) return refuse(back, 'admin.payrollDeduction.groupRequired');
  const body = {
    code: text(form, 'code').toLowerCase(),
    name: bilingual(form, 'name'),
    deductionSource: kind.source,
    payrollTreatmentCode: kind.treatment,
    ...measure.body,
    roundingMode: 'half-up',
    priority: optionalNumber(form, 'priority') ?? 100,
  };
  let outcome = await apiSend('POST', '/payroll/deduction-definitions', {
    payrollGroupId: groups[0],
    ...body,
  });
  for (const payrollGroupId of groups.slice(1)) {
    if (outcome.kind !== 'ok') break;
    outcome = await apiSend('POST', '/payroll/deduction-definitions', { payrollGroupId, ...body });
  }
  return finish(outcome, back, 'admin.result.deductionDefined');
};

/**
 * HR marks one employee's pay in a run as checked, or takes the mark off (owner, 17 Dec 2026: "a
 * tick beside each employee HR has checked"). The mark is a note for the people reviewing the run;
 * it changes no figure and approves nothing.
 */
export const markResultChecked = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PUT', `/payroll/results/${segment(form, 'payrollResultId')}/check`, {
      checked: text(form, 'checked') === 'true',
    }),
    backOf(form),
    text(form, 'checked') === 'true'
      ? 'admin.result.resultChecked'
      : 'admin.result.resultUnchecked',
  );
