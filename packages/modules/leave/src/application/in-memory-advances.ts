import type { Transaction } from '@work/kernel';

import { advanceLive, type AdvanceState } from '../domain/advance.js';
import { UniqueViolation, scoped } from './in-memory-support.js';
import type { AdvanceStore } from './advance-ports.js';

type Row = AdvanceState & { closedAt?: Date };

/** Days opened ahead, in memory, with the database's "one open row per person and type" rule. */
export class InMemoryAdvanceStore implements AdvanceStore {
  public readonly rows: Row[] = [];

  public current(
    transaction: Transaction,
    employmentId: string,
    leaveTypeId: string,
    today?: string,
  ): Promise<AdvanceState | undefined> {
    return Promise.resolve(
      this.live(transaction).find(
        (row) =>
          row.employmentId === employmentId &&
          row.leaveTypeId === leaveTypeId &&
          (today === undefined || advanceLive(row, today)),
      ),
    );
  }

  public open(
    transaction: Transaction,
    today: string,
    employmentId?: string,
  ): Promise<readonly AdvanceState[]> {
    return Promise.resolve(
      this.live(transaction).filter(
        (row) =>
          advanceLive(row, today) &&
          (employmentId === undefined || row.employmentId === employmentId),
      ),
    );
  }

  public insert(transaction: Transaction, state: AdvanceState): Promise<void> {
    const taken = this.live(transaction).some(
      (row) => row.employmentId === state.employmentId && row.leaveTypeId === state.leaveTypeId,
    );

    if (taken) return Promise.reject(new UniqueViolation('leave_advance_open_key'));
    this.rows.push({ ...state, version: 1 });
    return Promise.resolve();
  }

  public close(transaction: Transaction, id: string, at: Date): Promise<void> {
    const row = this.live(transaction).find((one) => one.id === id);

    if (row !== undefined) row.closedAt = at;
    return Promise.resolve();
  }

  private live(transaction: Transaction): Row[] {
    return scoped(this.rows, transaction).filter((row) => row.closedAt === undefined);
  }
}
