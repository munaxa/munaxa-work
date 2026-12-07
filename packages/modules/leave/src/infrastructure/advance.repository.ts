import { auditForUpdate } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { AdvanceState } from '../domain/advance.js';
import type { AdvanceStore } from '../application/advance-ports.js';
import { asNumber, asVersion, insertRow } from './row-writer.js';

/** Days HR opened ahead for one person and leave type, in PostgreSQL (`advance.ts`). */

interface AdvanceRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly employment_id: string;
  readonly leave_type_id: string;
  readonly allowed_minutes: number | string;
  readonly note: string;
  readonly created_by: string;
  readonly created_at: Date;
  readonly ends_on: string;
  readonly version: number | string;
}

const COLUMNS = `a.id, a.tenant_id, a.employment_id, a.leave_type_id, a.allowed_minutes, a.note,
  a.created_by, a.created_at, to_char(a.ends_on, 'YYYY-MM-DD') as ends_on, a.version`;

const toAdvance = (row: AdvanceRow): AdvanceState => ({
  id: row.id,
  tenantId: row.tenant_id,
  employmentId: row.employment_id,
  leaveTypeId: row.leave_type_id,
  allowedMinutes: asNumber(row.allowed_minutes),
  note: row.note,
  openedBy: row.created_by,
  openedAt: row.created_at,
  endsOn: row.ends_on,
  version: asVersion(row.version),
});

export class LeaveAdvanceRepository implements AdvanceStore {
  public async current(
    transaction: Transaction,
    employmentId: string,
    leaveTypeId: string,
    today?: string,
  ): Promise<AdvanceState | undefined> {
    const rows = await transaction.execute<AdvanceRow>(
      `select ${COLUMNS} from leave_advance a
        where a.tenant_id = $1 and a.employment_id = $2 and a.leave_type_id = $3
          and a.deleted_at is null and ($4::date is null or a.ends_on >= $4::date)`,
      [transaction.tenantId, employmentId, leaveTypeId, today ?? null],
    );
    const row = rows[0];

    return row === undefined ? undefined : toAdvance(row);
  }

  public async open(
    transaction: Transaction,
    today: string,
    employmentId?: string,
  ): Promise<readonly AdvanceState[]> {
    const rows = await transaction.execute<AdvanceRow>(
      `select ${COLUMNS} from leave_advance a
        where a.tenant_id = $1 and a.deleted_at is null and a.ends_on >= $3::date
          and ($2::uuid is null or a.employment_id = $2::uuid)
        order by a.created_at desc, a.id
        limit 500`,
      [transaction.tenantId, employmentId ?? null, today],
    );
    return rows.map(toAdvance);
  }

  public async insert(transaction: Transaction, state: AdvanceState): Promise<void> {
    await insertRow(
      transaction,
      'leave_advance',
      {
        id: state.id,
        tenant_id: state.tenantId,
        employment_id: state.employmentId,
        leave_type_id: state.leaveTypeId,
        allowed_minutes: state.allowedMinutes,
        note: state.note,
        ends_on: state.endsOn,
      },
      state.openedAt,
    );
  }

  public async close(transaction: Transaction, id: string, at: Date): Promise<void> {
    const audit = auditForUpdate(at);

    await transaction.execute(
      `update leave_advance
          set deleted_at = $3, deleted_by = $4, updated_at = $3, updated_by = $4,
              version = version + 1
        where tenant_id = $1 and id = $2 and deleted_at is null`,
      [transaction.tenantId, id, audit.updated_at, audit.updated_by],
    );
  }
}
