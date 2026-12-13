import { uuidV7, type Transaction } from '@work/kernel';

import { scoped } from './in-memory-support.js';
import type {
  StepTimeLimitState,
  StepTimeLimitStore,
  StepTimeLimitSubject,
} from './step-time-limit-ports.js';

type Row = StepTimeLimitState & { cleared?: boolean };

/** Flows' time limits, in memory, one live row per flow as the database keeps it. */
export class InMemoryStepTimeLimitStore implements StepTimeLimitStore {
  public readonly rows: Row[] = [];

  public all(transaction: Transaction): Promise<readonly StepTimeLimitState[]> {
    return Promise.resolve(this.live(transaction));
  }

  public put(
    transaction: Transaction,
    state: Omit<StepTimeLimitState, 'id' | 'version'>,
  ): Promise<void> {
    const found = this.find(transaction, state.subjectKind, state.subjectId);
    if (found === undefined) {
      this.rows.push({ ...state, id: uuidV7(), version: 1 });
    } else {
      this.rows[this.rows.indexOf(found)] = {
        ...found,
        hours: state.hours,
        version: found.version + 1,
      };
    }
    return Promise.resolve();
  }

  public clear(
    transaction: Transaction,
    subjectKind: StepTimeLimitSubject,
    subjectId: string,
  ): Promise<void> {
    const found = this.find(transaction, subjectKind, subjectId);
    if (found !== undefined) this.rows[this.rows.indexOf(found)] = { ...found, cleared: true };
    return Promise.resolve();
  }

  private find(
    transaction: Transaction,
    subjectKind: StepTimeLimitSubject,
    subjectId: string,
  ): Row | undefined {
    return this.live(transaction).find(
      (row) => row.subjectKind === subjectKind && row.subjectId === subjectId,
    );
  }

  private live(transaction: Transaction): Row[] {
    return scoped(this.rows, transaction).filter((row) => row.cleared !== true);
  }
}
