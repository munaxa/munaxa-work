import { auditForUpdate } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type { AttachmentMediaType, LeaveAttachmentState } from '../domain/leave-attachment.js';
import type { AttachmentStore } from '../application/attachment-ports.js';
import { asNumber, asVersion, insertRow } from './row-writer.js';

/**
 * Files attached to leave requests (ADR-0086), in `leave_request_attachment`.
 *
 * Metadata and bytes are read separately: every listing and every permission decision reads the
 * small row, and the `content` column is selected only by `content`, after the caller was allowed.
 * Claiming is one conditional update, so two requests racing for one upload cannot both have it.
 */

interface AttachmentRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly employment_id: string;
  readonly uploaded_by: string;
  readonly leave_request_id: string | null;
  readonly leave_claim_id: string | null;
  readonly file_name: string;
  readonly media_type: string;
  readonly size_bytes: number | string;
  readonly sha256: string;
  readonly version: number | string;
}

const COLUMNS = `a.id, a.tenant_id, a.employment_id, a.uploaded_by, a.leave_request_id, a.leave_claim_id, a.file_name,
  a.media_type, a.size_bytes, a.sha256, a.version`;

const toAttachment = (row: AttachmentRow): LeaveAttachmentState => ({
  id: row.id,
  tenantId: row.tenant_id,
  employmentId: row.employment_id,
  uploadedBy: row.uploaded_by,
  ...(row.leave_request_id === null ? {} : { leaveRequestId: row.leave_request_id }),
  ...(row.leave_claim_id === null ? {} : { leaveClaimId: row.leave_claim_id }),
  fileName: row.file_name,
  mediaType: row.media_type as AttachmentMediaType,
  sizeBytes: asNumber(row.size_bytes),
  sha256: row.sha256,
  version: asVersion(row.version),
});

export class LeaveAttachmentRepository implements AttachmentStore {
  public async insert(
    transaction: Transaction,
    state: LeaveAttachmentState,
    content: Uint8Array,
  ): Promise<void> {
    await insertRow(
      transaction,
      'leave_request_attachment',
      {
        id: state.id,
        tenant_id: state.tenantId,
        employment_id: state.employmentId,
        uploaded_by: state.uploadedBy,
        leave_request_id: state.leaveRequestId ?? null,
        leave_claim_id: state.leaveClaimId ?? null,
        file_name: state.fileName,
        media_type: state.mediaType,
        size_bytes: state.sizeBytes,
        sha256: state.sha256,
        content: Buffer.from(content),
      },
      new Date(),
    );
  }

  public async unclaimed(
    transaction: Transaction,
    id: string,
  ): Promise<LeaveAttachmentState | undefined> {
    const rows = await transaction.execute<AttachmentRow>(
      `select ${COLUMNS} from leave_request_attachment a
        where a.tenant_id = $1 and a.id = $2 and a.leave_request_id is null and a.leave_claim_id is null
          and a.deleted_at is null`,
      [transaction.tenantId, id],
    );
    const row = rows[0];

    return row === undefined ? undefined : toAttachment(row);
  }

  public async claim(
    transaction: Transaction,
    id: string,
    leaveRequestId: string,
  ): Promise<boolean> {
    const audit = auditForUpdate(new Date());
    const rows = await transaction.execute<{ readonly id: string }>(
      `update leave_request_attachment
          set leave_request_id = $3, updated_at = $4, updated_by = $5, version = version + 1
        where tenant_id = $1 and id = $2 and leave_request_id is null and leave_claim_id is null and deleted_at is null
        returning id`,
      [transaction.tenantId, id, leaveRequestId, audit.updated_at, audit.updated_by],
    );
    return rows.length === 1;
  }

  public async claimForClaim(
    transaction: Transaction,
    id: string,
    leaveClaimId: string,
  ): Promise<boolean> {
    const audit = auditForUpdate(new Date());
    const rows = await transaction.execute<{ readonly id: string }>(
      `update leave_request_attachment
          set leave_claim_id = $3, updated_at = $4, updated_by = $5, version = version + 1
        where tenant_id = $1 and id = $2 and leave_request_id is null and leave_claim_id is null
          and deleted_at is null
        returning id`,
      [transaction.tenantId, id, leaveClaimId, audit.updated_at, audit.updated_by],
    );
    return rows.length === 1;
  }

  public async forClaim(
    transaction: Transaction,
    leaveClaimId: string,
  ): Promise<LeaveAttachmentState | undefined> {
    const rows = await transaction.execute<AttachmentRow>(
      `select ${COLUMNS} from leave_request_attachment a
        where a.tenant_id = $1 and a.leave_claim_id = $2 and a.deleted_at is null
        order by a.created_at desc limit 1`,
      [transaction.tenantId, leaveClaimId],
    );
    const row = rows[0];

    return row === undefined ? undefined : toAttachment(row);
  }

  public async allForRequest(
    transaction: Transaction,
    leaveRequestId: string,
  ): Promise<readonly LeaveAttachmentState[]> {
    const rows = await transaction.execute<AttachmentRow>(
      `select ${COLUMNS} from leave_request_attachment a
        where a.tenant_id = $1 and a.leave_request_id = $2 and a.deleted_at is null
        order by a.created_at asc, a.id asc limit 20`,
      [transaction.tenantId, leaveRequestId],
    );

    return rows.map(toAttachment);
  }

  public async allForClaim(
    transaction: Transaction,
    leaveClaimId: string,
  ): Promise<readonly LeaveAttachmentState[]> {
    const rows = await transaction.execute<AttachmentRow>(
      `select ${COLUMNS} from leave_request_attachment a
        where a.tenant_id = $1 and a.leave_claim_id = $2 and a.deleted_at is null
        order by a.created_at asc, a.id asc limit 20`,
      [transaction.tenantId, leaveClaimId],
    );

    return rows.map(toAttachment);
  }

  public async forRequest(
    transaction: Transaction,
    leaveRequestId: string,
  ): Promise<LeaveAttachmentState | undefined> {
    const rows = await transaction.execute<AttachmentRow>(
      `select ${COLUMNS} from leave_request_attachment a
        where a.tenant_id = $1 and a.leave_request_id = $2 and a.deleted_at is null
        order by a.created_at desc limit 1`,
      [transaction.tenantId, leaveRequestId],
    );
    const row = rows[0];

    return row === undefined ? undefined : toAttachment(row);
  }

  public async content(transaction: Transaction, id: string): Promise<Uint8Array | undefined> {
    const rows = await transaction.execute<{ readonly content: Uint8Array }>(
      `select a.content from leave_request_attachment a
        where a.tenant_id = $1 and a.id = $2 and a.deleted_at is null`,
      [transaction.tenantId, id],
    );
    return rows[0]?.content;
  }

  public async unclaimedBy(transaction: Transaction, uploadedBy: string): Promise<number> {
    const rows = await transaction.execute<{ readonly waiting: number | string }>(
      `select count(*) as waiting from leave_request_attachment a
        where a.tenant_id = $1 and a.uploaded_by = $2 and a.leave_request_id is null and a.leave_claim_id is null
          and a.deleted_at is null`,
      [transaction.tenantId, uploadedBy],
    );
    return asNumber(rows[0]?.waiting ?? 0);
  }

  public async removeUnclaimedBefore(transaction: Transaction, before: Date): Promise<number> {
    const rows = await transaction.execute<{ readonly id: string }>(
      `delete from leave_request_attachment
        where tenant_id = $1 and leave_request_id is null and leave_claim_id is null and created_at < $2
        returning id`,
      [transaction.tenantId, before],
    );
    return rows.length;
  }
}
