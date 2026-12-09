import { success, uuidV7, type Command, type CommandHandler } from '@work/kernel';

import { recordReversal, reverseRun } from '../domain/payroll-run.js';
import { CALCULATION_VERSION } from '../domain/payroll-calculation.js';
import { conflicted, currentActor, refusedBy } from './payroll-context.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

export interface ReverseRunCommand extends Command {
  readonly commandName: 'payroll.reverse-run';
  readonly payrollRunId: string;
  readonly reasonCode: string;
}

export interface RunReversed {
  readonly reversalRunId: string;
}

/**
 * A reversal creates a **new run** referencing the original, written already finalized with no
 * results (see `recordReversal`): it records the undo and never pays anything itself.
 *
 * The original run, its results, its lines and its snapshot are untouched — the trigger would
 * refuse anything else. What this command establishes is the auditable fact that the original was
 * reversed, by whom, and under which new run. The month is paid again only by a correction run that
 * HR calculates, approves and finalizes like any other.
 *
 * Accounting and payment outputs of a reversed run are **not deleted**. They may already have left
 * the system, and a row deleted here would not unsend them.
 */
export const reverseRunHandler = (
  dependencies: PayrollDependencies,
): CommandHandler<ReverseRunCommand, RunReversed> => ({
  commandName: 'payroll.reverse-run',
  permission: PayrollPermissions.reverse,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const run = await dependencies.stores.runs.byId(transaction, command.payrollRunId);

      if (run === undefined) return conflicted<RunReversed>('run_not_found');

      const reversed = reverseRun(run, dependencies.clock.now(), currentActor());

      if (!reversed.ok) return refusedBy<RunReversed>(reversed.error);

      const existing = await dependencies.stores.runs.forPeriod(transaction, run.payrollPeriodId);
      const reversal = recordReversal(
        {
          payrollRunId: uuidV7(),
          payrollPeriodId: run.payrollPeriodId,
          payrollGroupId: run.payrollGroupId,
          runSequence: existing.length + 1,
          runKind: 'reversal',
          calculationVersion: CALCULATION_VERSION,
          ruleSetDigest: run.ruleSetDigest,
          eligibilityRuleVersion: run.eligibilityRuleVersion,
          reversalOfRunId: run.payrollRunId,
        },
        dependencies.clock.now(),
        currentActor(),
      );

      await dependencies.stores.runs.insert(transaction, reversal);
      await dependencies.stores.runs.update(transaction, reversed.value, run.version);

      return success({ reversalRunId: reversal.payrollRunId });
    }),
});
