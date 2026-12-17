import { auditForInsert } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { SetupChange, SetupChangeStore } from '../application/setup-change-port.js';

interface SetupChangeRow {
  readonly subject_kind: 'component' | 'plan';
  readonly subject_id: string;
  readonly previous_state: Record<string, unknown>;
  readonly new_state: Record<string, unknown>;
  readonly changed_by: string;
  readonly changed_at: Date;
}

/** `compensation_setup_change`: insert and read, and nothing else (review L-1). */
export class SetupChangeRepository implements SetupChangeStore {
  public async insert(transaction: Transaction, change: SetupChange): Promise<void> {
    const audit = auditForInsert(change.changedAt);
    await transaction.execute(
      `insert into compensation_setup_change (tenant_id, subject_kind, subject_id, previous_state,
                                              new_state, changed_by, changed_at, created_at,
                                              created_by, updated_at, updated_by, version)
       values ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9, $8, $9, 0)`,
      [
        transaction.tenantId,
        change.subjectKind,
        change.subjectId,
        JSON.stringify(change.previous),
        JSON.stringify(change.next),
        change.changedBy,
        change.changedAt,
        audit.created_at,
        audit.created_by,
      ],
    );
  }

  public async recent(transaction: Transaction, limit: number): Promise<readonly SetupChange[]> {
    const rows = await transaction.execute<SetupChangeRow>(
      `select subject_kind, subject_id, previous_state, new_state, changed_by, changed_at
         from compensation_setup_change
        where tenant_id = $1 and deleted_at is null
        order by changed_at desc, id desc
        limit $2`,
      [transaction.tenantId, limit],
    );
    return rows.map((row) => ({
      subjectKind: row.subject_kind,
      subjectId: row.subject_id,
      previous: row.previous_state,
      next: row.new_state,
      changedBy: row.changed_by,
      changedAt: new Date(row.changed_at),
    }));
  }
}
