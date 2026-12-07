import { auditForUpdate } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { PersonalDaysState } from '../domain/personal-days.js';
import type { PersonalDaysStore } from '../application/advance-ports.js';
import { asNumber, asVersion, insertRow } from './row-writer.js';

/** One person's own yearly days of a leave type, in PostgreSQL (`personal-days.ts`). */

interface PersonalDaysRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly employment_id: string;
  readonly leave_type_id: string;
  readonly minutes_per_year: number | string;
  readonly note: string;
  readonly created_by: string;
  readonly created_at: Date;
  readonly version: number | string;
}

const COLUMNS = `d.id, d.tenant_id, d.employment_id, d.leave_type_id, d.minutes_per_year, d.note,
  d.created_by, d.created_at, d.version`;

const toPersonalDays = (row: PersonalDaysRow): PersonalDaysState => ({
  id: row.id,
  tenantId: row.tenant_id,
  employmentId: row.employment_id,
  leaveTypeId: row.leave_type_id,
  minutesPerYear: asNumber(row.minutes_per_year),
  note: row.note,
  setBy: row.created_by,
  setAt: row.created_at,
  version: asVersion(row.version),
});

export class LeavePersonalDaysRepository implements PersonalDaysStore {
  public async current(
    transaction: Transaction,
    employmentId: string,
    leaveTypeId: string,
  ): Promise<PersonalDaysState | undefined> {
    const rows = await transaction.execute<PersonalDaysRow>(
      `select ${COLUMNS} from leave_personal_days d
        where d.tenant_id = $1 and d.employment_id = $2 and d.leave_type_id = $3
          and d.deleted_at is null`,
      [transaction.tenantId, employmentId, leaveTypeId],
    );
    const row = rows[0];

    return row === undefined ? undefined : toPersonalDays(row);
  }

  public async forEmployment(
    transaction: Transaction,
    employmentId: string,
  ): Promise<readonly PersonalDaysState[]> {
    const rows = await transaction.execute<PersonalDaysRow>(
      `select ${COLUMNS} from leave_personal_days d
        where d.tenant_id = $1 and d.employment_id = $2 and d.deleted_at is null
        order by d.created_at desc, d.id
        limit 100`,
      [transaction.tenantId, employmentId],
    );
    return rows.map(toPersonalDays);
  }

  public async insert(transaction: Transaction, state: PersonalDaysState): Promise<void> {
    await insertRow(
      transaction,
      'leave_personal_days',
      {
        id: state.id,
        tenant_id: state.tenantId,
        employment_id: state.employmentId,
        leave_type_id: state.leaveTypeId,
        minutes_per_year: state.minutesPerYear,
        note: state.note,
      },
      state.setAt,
    );
  }

  public async close(transaction: Transaction, id: string, at: Date): Promise<void> {
    const audit = auditForUpdate(at);

    await transaction.execute(
      `update leave_personal_days
          set deleted_at = $3, deleted_by = $4, updated_at = $3, updated_by = $4,
              version = version + 1
        where tenant_id = $1 and id = $2 and deleted_at is null`,
      [transaction.tenantId, id, audit.updated_at, audit.updated_by],
    );
  }
}
