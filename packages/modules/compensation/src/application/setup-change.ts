import { success, type Query, type QueryHandler, type Transaction } from '@work/kernel';

import type { CompensationComponentState } from '../domain/compensation-component.js';
import { currentActor } from './compensation-context.js';
import type { CompensationDependencies } from './compensation-dependencies.js';
import { changedFields, type SetupChange } from './setup-change-port.js';
import { CompensationPermissions } from './compensation-permissions.js';
import type { CompensationSetupChangeView } from '../contracts/setup-change-view.js';

/** What a pay item's "Change" can alter: the fields kept before and after. */
export const componentTerms = (
  state: CompensationComponentState,
): Readonly<Record<string, unknown>> => ({
  name: state.name,
  payrollTreatmentCode: state.payrollTreatmentCode,
  proratable: state.proratable,
});

/** Writes one history row for a definition change, only when something actually changed. */
export const keepSetupChange = async (
  dependencies: CompensationDependencies,
  transaction: Transaction,
  change: {
    readonly subjectKind: SetupChange['subjectKind'];
    readonly subjectId: string;
    readonly before: Readonly<Record<string, unknown>>;
    readonly after: Readonly<Record<string, unknown>>;
  },
): Promise<void> => {
  const fields = changedFields(change.before, change.after);
  if (fields === undefined) return;
  await dependencies.stores.setupChanges.insert(transaction, {
    subjectKind: change.subjectKind,
    subjectId: change.subjectId,
    previous: fields.previous,
    next: fields.next,
    changedBy: currentActor(),
    changedAt: dependencies.clock.now(),
  });
};

export interface ListSetupChanges extends Query {
  readonly queryName: 'compensation.setup-changes';
}

/** The latest 100 changes to pay setup, for Settings > Pay > History. Configuration, no salaries. */
export const listSetupChangesHandler = (
  dependencies: CompensationDependencies,
): QueryHandler<ListSetupChanges, { readonly items: readonly CompensationSetupChangeView[] }> => ({
  queryName: 'compensation.setup-changes',
  permission: CompensationPermissions.read,

  handle: async () =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const changes = await dependencies.stores.setupChanges.recent(transaction, 100);
      return success({
        items: changes.map((change) => ({
          subjectKind: change.subjectKind,
          subjectId: change.subjectId,
          previous: change.previous,
          next: change.next,
          changedBy: change.changedBy,
          changedAt: change.changedAt.toISOString(),
        })),
      });
    }),
});
