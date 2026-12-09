import type { ImportBatchState } from '../application/attendance-ports.js';

import { asVersion, orNull, type RowValues } from './row-writer.js';

/** The rows of an import batch: one file of punches, and what became of its lines. */

export interface ImportBatchRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly source: string;
  readonly source_label: string | null;
  readonly submitted_at: Date;
  readonly submitted_by: string;
  readonly rows_submitted: number | string;
  readonly rows_created: number | string;
  readonly rows_skipped: number | string;
  readonly rows_failed: number | string;
  readonly version: number | string;
}

export const IMPORT_COLUMNS = `b.id, b.tenant_id, b.source, b.source_label, b.submitted_at,
  b.submitted_by, b.rows_submitted, b.rows_created, b.rows_skipped, b.rows_failed, b.version`;

export const toImportBatch = (row: ImportBatchRow): ImportBatchState => ({
  id: row.id,
  tenantId: row.tenant_id,
  source: row.source,
  ...(row.source_label === null ? {} : { sourceLabel: row.source_label }),
  submittedAt: row.submitted_at,
  submittedBy: row.submitted_by,
  rowsSubmitted: asVersion(row.rows_submitted),
  rowsCreated: asVersion(row.rows_created),
  rowsSkipped: asVersion(row.rows_skipped),
  rowsFailed: asVersion(row.rows_failed),
  version: asVersion(row.version),
});

const mutableBatch = (state: ImportBatchState): RowValues => ({
  rows_submitted: state.rowsSubmitted,
  rows_created: state.rowsCreated,
  rows_skipped: state.rowsSkipped,
  rows_failed: state.rowsFailed,
});

export const importBatchInsert = (state: ImportBatchState): RowValues => ({
  id: state.id,
  tenant_id: state.tenantId,
  source: state.source,
  source_label: orNull(state.sourceLabel),
  submitted_at: state.submittedAt,
  submitted_by: state.submittedBy,
  ...mutableBatch(state),
});

export const importBatchUpdate = (state: ImportBatchState): RowValues => mutableBatch(state);
