import { success, type Query, type QueryHandler, type Transaction } from '@work/kernel';

import type { CompensationComponentState } from '../domain/compensation-component.js';
import { currentActor } from './compensation-context.js';
import type { CompensationDependencies } from './compensation-dependencies.js';
import { CompensationPermissions } from './compensation-permissions.js';
import type { CompensationSetupChangeView } from '../contracts/setup-change-view.js';

/**
 * A change to a pay item or pay plan definition, kept with the values before and after (owner,
 * 17 Dec 2026, review L-1). Changing a pay item's tax and Social Security treatment changes the
 * next calculation for everybody who has it, so the old value must stay visible. Rows are only
 * ever added: there is no update and no delete.
 */
export interface SetupChange {
  readonly subjectKind: 'component' | 'plan';
  readonly subjectId: string;
  readonly previous: Readonly<Record<string, unknown>>;
  readonly next: Readonly<Record<string, unknown>>;
  readonly changedBy: string;
  readonly changedAt: Date;
}

export interface SetupChangeStore {
  insert(transaction: Transaction, change: SetupChange): Promise<void>;
  /** The latest changes first, at most [limit]. */
  recent(transaction: Transaction, limit: number): Promise<readonly SetupChange[]>;
}

/** Only the fields that changed, before and after; undefined when nothing changed. */
export const changedFields = (
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): { previous: Record<string, unknown>; next: Record<string, unknown> } | undefined => {
  const previous: Record<string, unknown> = {};
  const next: Record<string, unknown> = {};
  for (const key of Object.keys(after)) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    previous[key] = before[key];
    next[key] = after[key];
  }
  return Object.keys(next).length === 0 ? undefined : { previous, next };
};

/** In memory, for the application and API suites. */
export class InMemorySetupChangeStore implements SetupChangeStore {
  private readonly rows = new Map<string, SetupChange[]>();

  public insert(transaction: Transaction, change: SetupChange): Promise<void> {
    const held = this.rows.get(transaction.tenantId) ?? [];
    held.push(change);
    this.rows.set(transaction.tenantId, held);
    return Promise.resolve();
  }

  public recent(transaction: Transaction, limit: number): Promise<readonly SetupChange[]> {
    const held = this.rows.get(transaction.tenantId) ?? [];
    return Promise.resolve([...held].reverse().slice(0, limit));
  }
}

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
