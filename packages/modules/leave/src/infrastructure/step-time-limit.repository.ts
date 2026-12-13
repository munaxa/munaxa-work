import { auditForUpdate } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type {
  StepTimeLimitState,
  StepTimeLimitStore,
  StepTimeLimitSubject,
} from '../application/step-time-limit-ports.js';
import { asNumber, asVersion, insertRow } from './row-writer.js';

interface StepTimeLimitRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly subject_kind: StepTimeLimitSubject;
  readonly subject_id: string;
  readonly hours: number | string;
  readonly version: number | string;
}

const COLUMNS = 'l.id, l.tenant_id, l.subject_kind, l.subject_id, l.hours, l.version';

const toState = (row: StepTimeLimitRow): StepTimeLimitState => ({
  id: row.id,
  tenantId: row.tenant_id,
  subjectKind: row.subject_kind,
  subjectId: row.subject_id,
  hours: asNumber(row.hours),
  version: asVersion(row.version),
});

/** Flows' time limits in PostgreSQL: one live row per flow, a cleared one soft-deleted. */
export class LeaveStepTimeLimitRepository implements StepTimeLimitStore {
  public async all(transaction: Transaction): Promise<readonly StepTimeLimitState[]> {
    const rows = await transaction.execute<StepTimeLimitRow>(
      `select ${COLUMNS} from leave_step_time_limit l
        where l.tenant_id = $1 and l.deleted_at is null
        order by l.subject_kind, l.subject_id
        limit 1000`,
      [transaction.tenantId],
    );
    return rows.map(toState);
  }

  public async put(
    transaction: Transaction,
    state: Omit<StepTimeLimitState, 'id' | 'version'>,
  ): Promise<void> {
    const audit = auditForUpdate(new Date());
    const updated = await transaction.execute<{ readonly id: string }>(
      `update leave_step_time_limit
          set hours = $4, updated_at = $5, updated_by = $6, version = version + 1
        where tenant_id = $1 and subject_kind = $2 and subject_id = $3 and deleted_at is null
        returning id`,
      [
        transaction.tenantId,
        state.subjectKind,
        state.subjectId,
        state.hours,
        audit.updated_at,
        audit.updated_by,
      ],
    );
    if (updated.length > 0) return;
    await insertRow(
      transaction,
      'leave_step_time_limit',
      {
        tenant_id: transaction.tenantId,
        subject_kind: state.subjectKind,
        subject_id: state.subjectId,
        hours: state.hours,
      },
      new Date(),
    );
  }

  public async clear(
    transaction: Transaction,
    subjectKind: StepTimeLimitSubject,
    subjectId: string,
  ): Promise<void> {
    const audit = auditForUpdate(new Date());
    await transaction.execute(
      `update leave_step_time_limit
          set deleted_at = $4, deleted_by = $5, updated_at = $4, updated_by = $5,
              version = version + 1
        where tenant_id = $1 and subject_kind = $2 and subject_id = $3 and deleted_at is null`,
      [transaction.tenantId, subjectKind, subjectId, audit.updated_at, audit.updated_by],
    );
  }
}
