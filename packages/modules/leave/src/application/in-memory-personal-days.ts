import type { Transaction } from '@work/kernel';

import type { PersonalDaysState } from '../domain/personal-days.js';
import { UniqueViolation, scoped } from './in-memory-support.js';
import type { PersonalDaysStore } from './advance-ports.js';

type Row = PersonalDaysState & { closedAt?: Date };

/** One person's own yearly days, in memory, with the database's one-open-row rule. */
export class InMemoryPersonalDaysStore implements PersonalDaysStore {
  public readonly rows: Row[] = [];

  public current(
    transaction: Transaction,
    employmentId: string,
    leaveTypeId: string,
  ): Promise<PersonalDaysState | undefined> {
    return Promise.resolve(
      this.live(transaction).find(
        (row) => row.employmentId === employmentId && row.leaveTypeId === leaveTypeId,
      ),
    );
  }

  public forEmployment(
    transaction: Transaction,
    employmentId: string,
  ): Promise<readonly PersonalDaysState[]> {
    return Promise.resolve(
      this.live(transaction).filter((row) => row.employmentId === employmentId),
    );
  }

  public insert(transaction: Transaction, state: PersonalDaysState): Promise<void> {
    const taken = this.live(transaction).some(
      (row) => row.employmentId === state.employmentId && row.leaveTypeId === state.leaveTypeId,
    );

    if (taken) return Promise.reject(new UniqueViolation('leave_personal_days_open_key'));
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
