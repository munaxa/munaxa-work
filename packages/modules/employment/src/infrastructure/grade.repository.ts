import { Repository } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { GradeStore } from '../application/employment-ports.js';
import type { EmploymentGradeState } from '../domain/employment-grade.js';

import { asVersion, insertRow } from './row-writer.js';

interface GradeRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly code: string;
  readonly name: { en: string; ar: string };
  readonly ordinal: number;
  readonly status: 'active' | 'retired';
  readonly version: number | string;
}

const COLUMNS = 'id, tenant_id, code, name, ordinal, status, version';

const toState = (row: GradeRow): EmploymentGradeState => ({
  id: row.id,
  tenantId: row.tenant_id,
  code: row.code,
  name: { en: row.name.en, ar: row.name.ar },
  ordinal: Number(row.ordinal),
  status: row.status,
  version: asVersion(row.version),
});

/** The company's staff grades (owner, 28 Dec 2026). */
export class GradeRepository
  extends Repository<{ id: string; version: number }>
  implements GradeStore
{
  public constructor() {
    super('employment_grade');
  }

  public async all(transaction: Transaction): Promise<readonly EmploymentGradeState[]> {
    const rows = await transaction.execute<GradeRow>(
      `select ${COLUMNS} from employment_grade
        where tenant_id = $1 and deleted_at is null order by ordinal, code`,
      [transaction.tenantId],
    );
    return rows.map(toState);
  }

  public async byId(
    transaction: Transaction,
    id: string,
  ): Promise<EmploymentGradeState | undefined> {
    const rows = await transaction.execute<GradeRow>(
      `select ${COLUMNS} from employment_grade
        where id = $1 and tenant_id = $2 and deleted_at is null`,
      [id, transaction.tenantId],
    );
    const row = rows[0];

    return row === undefined ? undefined : toState(row);
  }

  public async insert(transaction: Transaction, state: EmploymentGradeState): Promise<void> {
    await insertRow(
      transaction,
      'employment_grade',
      {
        id: state.id,
        tenant_id: state.tenantId,
        code: state.code,
        name: JSON.stringify(state.name),
        ordinal: state.ordinal,
        status: state.status,
      },
      new Date(),
    );
  }

  public async update(
    transaction: Transaction,
    state: EmploymentGradeState,
    expected: number,
  ): Promise<void> {
    await this.updateRow(transaction, state.id, expected, {
      name: JSON.stringify(state.name),
      ordinal: state.ordinal,
      status: state.status,
    });
  }
}
