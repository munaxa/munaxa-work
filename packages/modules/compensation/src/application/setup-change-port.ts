import type { Transaction } from '@work/kernel';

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
