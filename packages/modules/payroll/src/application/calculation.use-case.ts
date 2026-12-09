import { uuidV7, type CommandHandler, type Transaction } from '@work/kernel';

import { digestOf } from '../domain/digest.js';
import { drive } from './calculation-driver.js';
import type { CalculateRunCommand, RunCalculated, RunContext } from './calculation-contract.js';
import { CALCULATION_VERSION } from '../domain/payroll-calculation.js';
import { createPayrollRun, paysThePeriod } from '../domain/payroll-run.js';
import type { PayrollGroupState } from '../domain/payroll-group.js';
import type { PayrollPeriodState } from '../domain/payroll-period.js';
import type { PayrollRunState } from '../domain/payroll-run.js';
import type { DeductionDefinitionState } from '../domain/deductions.js';
import { conflicted } from './payroll-context.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

/**
 * Calculating a run: **bounded batches, a resumable cursor, and no tenant in memory**.
 *
 * A hundred-thousand-employee run is two hundred transactions rather than one. Each batch reads its
 * four sources once, calculates purely, and writes its rows in four multi-row inserts; the cursor
 * on the run says where the next batch resumes. A crash at employee sixty thousand leaves sixty
 * thousand results committed and a cursor pointing at the next one — no duplicates, because the
 * result's unique index is the idempotency key, and no restart.
 *
 * **A run whose cursor has not reached the end is not `calculated`**, so a partial run cannot be
 * approved. That invariant lives in `completeCalculation` rather than here, because an invariant
 * enforced in one place cannot be forgotten in another.
 *
 * Recalculation is the same code with a narrower population: reconciliation names which employments
 * went stale, and only those are recomputed (D-14). An unaffected result is never touched.
 */

export const calculateRunHandler = (
  dependencies: PayrollDependencies,
): CommandHandler<CalculateRunCommand, RunCalculated> => ({
  commandName: 'payroll.calculate',
  permission: PayrollPermissions.calculate,

  handle: async (command) => {
    const prepared = await prepare(dependencies, command);

    if (!prepared.ok) return prepared.failure;

    return drive(dependencies, command, prepared.context);
  },
});

type Prepared =
  | { readonly ok: true; readonly context: RunContext }
  | { readonly ok: false; readonly failure: ReturnType<typeof conflicted<RunCalculated>> };

/**
 * The run, its period, its group and its rules — resolved once, in their own transaction.
 *
 * The country code comes from Organization's published legal-entity read, and **`known: false` is
 * a refusal** rather than "no country": calculating a workforce under no statutory rules because
 * Organization was briefly unreachable would be silently wrong (ADR-0056).
 */
const prepare = async (
  dependencies: PayrollDependencies,
  command: CalculateRunCommand,
): Promise<Prepared> =>
  dependencies.unitOfWork.execute(async (transaction) => {
    const period = await dependencies.stores.periods.byId(transaction, command.payrollPeriodId);

    if (period === undefined) return refused('period_not_found');
    if (period.status !== 'open' && period.status !== 'calculating') {
      return refused('period_not_open');
    }

    const group = await dependencies.stores.groups.byId(transaction, period.payrollGroupId);

    if (group === undefined) return refused('group_not_found');

    const entity = await dependencies.organization.legalEntity(group.legalEntityId);

    if (!entity.known) return refused('organization_unavailable');

    const definitions = await dependencies.stores.deductionDefinitions.forGroup(
      transaction,
      group.payrollGroupId,
    );
    const run = await runFor(dependencies, { transaction, command, period, group, definitions });

    const usable = usableRun(run);

    if (!usable.ok) return refused(usable.reason);

    return {
      ok: true,
      context: {
        period,
        group,
        definitions,
        run: usable.run,
        ...(entity.entity === undefined ? {} : { countryCode: entity.entity.countryCode }),
      },
    };
  });

const refused = (reason: string): Prepared => ({ ok: false, failure: conflicted(reason) });

/**
 * Why a run cannot be calculated into, if it cannot. **A finalized run is never recalculated
 * into.** Its rows are frozen and the trigger would refuse the writes anyway (ADR-0066), but a
 * caller who named one deserves a refusal rather than a partial batch that fails halfway through.
 * The remedy is a correction run.
 */
const usableRun = (
  run: PayrollRunState | typeof ALREADY_OPEN | typeof ALREADY_PAID | undefined,
):
  | { readonly ok: true; readonly run: PayrollRunState }
  | { readonly ok: false; readonly reason: string } => {
  if (run === undefined) return { ok: false, reason: 'run_not_found' };
  if (run === ALREADY_OPEN) return { ok: false, reason: 'run_already_open' };
  if (run === ALREADY_PAID) return { ok: false, reason: 'period_already_paid' };
  // A reversal is a record of what was undone, never a payroll to calculate. Calculated, it paid the
  // month a second time with positive lines (independent audit 9 Dec, N-2).
  if (run.runKind === 'reversal') return { ok: false, reason: 'run_is_reversal' };
  return run.status === 'finalized' || run.status === 'reversed'
    ? { ok: false, reason: 'run_finalized' }
    : { ok: true, run };
};

/**
 * The existing run, or a new one.
 *
 * The `payroll_run_active_idx` partial unique index permits **one non-terminal run per period**, so
 * two concurrent calculation commands cannot both create one — the loser is refused rather than
 * silently forking the period into two payrolls.
 */
interface RunRequest {
  readonly transaction: Transaction;
  readonly command: CalculateRunCommand;
  readonly period: PayrollPeriodState;
  readonly group: PayrollGroupState;
  readonly definitions: readonly DeductionDefinitionState[];
}

const OPEN_RUN_STATUSES: ReadonlySet<string> = new Set([
  'draft',
  'calculating',
  'calculated',
  'stale',
  'approved',
]);

/** The period already has a run waiting for a decision: recalculate or approve that one. */
const ALREADY_OPEN = 'already_open' as const;

/**
 * The period was already paid by a finalized run that nobody reversed. A new run here used to be a
 * `correction` that recalculated **everyone in full** and paid the month a second time (independent
 * audit 9 Dec, N-1). The remedy is explicit: reverse the finalized run, then calculate again.
 */
const ALREADY_PAID = 'already_paid' as const;

const runFor = async (
  dependencies: PayrollDependencies,
  request: RunRequest,
): Promise<PayrollRunState | typeof ALREADY_OPEN | typeof ALREADY_PAID | undefined> => {
  const { transaction, command, period, group, definitions } = request;

  if (command.payrollRunId !== undefined) {
    return dependencies.stores.runs.byId(transaction, command.payrollRunId);
  }

  const existing = await dependencies.stores.runs.forPeriod(transaction, period.payrollPeriodId);
  // **One open run per period** (the `payroll_run_active_idx` partial unique index). Pressing
  // "Calculate payroll" again (owner test 9 Dec) used to try to insert a second run and hit that
  // index as a 500. A run that never finished calculating is resumed; one that is calculated,
  // stale or approved is refused by name so the screen can open it instead.
  const open = existing.find(
    (run) => OPEN_RUN_STATUSES.has(run.status) && run.runKind !== 'reversal',
  );

  if (open !== undefined) {
    return open.status === 'draft' || open.status === 'calculating' ? open : ALREADY_OPEN;
  }
  if (existing.some(paysThePeriod)) return ALREADY_PAID;

  const created = createPayrollRun({
    payrollRunId: uuidV7(),
    payrollPeriodId: period.payrollPeriodId,
    payrollGroupId: group.payrollGroupId,
    runSequence: existing.length + 1,
    // Only reached once every finalized run of the period was reversed: the new run replaces it.
    runKind: existing.some((run) => run.status === 'reversed') ? 'correction' : 'regular',
    calculationVersion: CALCULATION_VERSION,
    ruleSetDigest: ruleSetDigestOf(group, definitions),
    eligibilityRuleVersion: group.eligibilityRuleVersion,
    ...(group.countryPackId === undefined ? {} : { countryPackId: group.countryPackId }),
    ...(group.countryPackVersion === undefined
      ? {}
      : { countryPackVersion: group.countryPackVersion }),
  });

  await dependencies.stores.runs.insert(transaction, created);
  return created;
};

/**
 * The digest that catches what a version number misses.
 *
 * The code did not change and the calculation version is the same, but a tenant edited a deduction
 * definition between two runs. Without this the difference is invisible; with it, it is a stale
 * marker (D-10).
 */
export const ruleSetDigestOf = (
  group: PayrollGroupState,
  definitions: readonly DeductionDefinitionState[],
): string =>
  digestOf([
    group.prorationBasis,
    group.roundingMode,
    String(group.paysSuspended),
    String(group.eligibilityRuleVersion),
    group.countryPackId ?? 'none',
    String(group.countryPackVersion ?? 0),
    ...[...definitions]
      .map(
        (definition) =>
          `${definition.code}:${definition.basis}:${definition.basisPoints ?? ''}:${
            definition.fixedAmount?.amountMinor ?? ''
          }:${definition.roundingMode}:${definition.priority}:${String(definition.active)}`,
      )
      .sort(),
  ]);
