import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
} from '@work/kernel';

import type { PayrollResultCheckView } from '../contracts/result-check-view.js';
import { currentActor, notFound } from './payroll-context.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

export type { ResultCheck, ResultCheckStore } from './result-check-port.js';

/**
 * "Checked" ticks on a pay run's employees (owner, 17 Dec 2026): HR marks each person whose pay it
 * has looked at, so whoever reviews next knows who is done. The tick changes no money and is seen
 * by every reviewer of the run.
 *
 * **Who.** Seeing the ticks sits behind `payroll.read-result`, the permission that shows that pay.
 * Ticking is for the people who approve payroll (owner, 17 Dec 2026, review L-2): `payroll.approve`.
 * Nobody gains a read here.
 *
 * **History.** Taking a tick off keeps the row, marked removed with who and when, so nothing about
 * who checked whom is lost; a new tick after that is a new row.
 */

export interface MarkResultChecked extends Command {
  readonly commandName: 'payroll.mark-result-checked';
  readonly payrollResultId: string;
  readonly checked: boolean;
}

export interface ListResultChecks extends Query {
  readonly queryName: 'payroll.result-checks';
  readonly payrollRunId: string;
}

export const markResultCheckedHandler = (
  dependencies: PayrollDependencies,
): CommandHandler<MarkResultChecked, { readonly checked: boolean }> => ({
  commandName: 'payroll.mark-result-checked',
  permission: PayrollPermissions.approve,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const result = await dependencies.stores.results.byId(transaction, command.payrollResultId);
      if (result === undefined) return notFound<{ readonly checked: boolean }>('payroll-result');

      if (command.checked) {
        await dependencies.stores.resultChecks.mark(transaction, {
          payrollResultId: result.payrollResultId,
          payrollRunId: result.payrollRunId,
          checkedBy: currentActor(),
          checkedAt: dependencies.clock.now(),
        });
      } else {
        await dependencies.stores.resultChecks.unmark(transaction, result.payrollResultId, {
          removedBy: currentActor(),
          removedAt: dependencies.clock.now(),
        });
      }
      return success({ checked: command.checked });
    }),
});

export const listResultChecksHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ListResultChecks, { readonly items: readonly PayrollResultCheckView[] }> => ({
  queryName: 'payroll.result-checks',
  permission: PayrollPermissions.readResult,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const checks = await dependencies.stores.resultChecks.forRun(transaction, query.payrollRunId);
      return success({
        items: checks.map((check) => ({
          payrollResultId: check.payrollResultId,
          payrollRunId: check.payrollRunId,
          checkedBy: check.checkedBy,
          checkedAt: check.checkedAt.toISOString(),
        })),
      });
    }),
});
