import { auditForUpdate } from '@work/persistence';
import type { Transaction } from '@work/kernel';

import type {
  ClaimDecisionState,
  ClaimKind,
  ClaimState,
  ClaimTypeState,
} from '../domain/leave-claim.js';
import type { ClaimFilter, ClaimStore } from '../application/claim-ports.js';
import {
  CLAIM_COLUMNS,
  TYPE_COLUMNS,
  claimValues,
  toClaim,
  toDecision,
  toType,
  type ClaimRow,
  type DecisionRow,
  type TypeRow,
} from './claim-rows.js';
import { insertRow } from './row-writer.js';

/** Overtime and expense claims, their types and decisions, in PostgreSQL (ADR-0087). */

export class LeaveClaimRepository implements ClaimStore {
  public async insertType(transaction: Transaction, state: ClaimTypeState): Promise<void> {
    await insertRow(
      transaction,
      'leave_claim_type',
      {
        id: state.id,
        tenant_id: state.tenantId,
        kind: state.kind,
        code: state.code,
        name_en: state.name.en,
        name_ar: state.name.ar,
        approval_steps: [...state.approvalSteps],
        attachment_required: state.attachmentRequired,
        currency: state.currency ?? null,
        active: state.active,
      },
      new Date(),
    );
  }

  public async updateType(
    transaction: Transaction,
    state: ClaimTypeState,
    expectedVersion: number,
  ): Promise<boolean> {
    const audit = auditForUpdate(new Date());
    const rows = await transaction.execute<{ readonly id: string }>(
      `update leave_claim_type
          set name_en = $4, name_ar = $5, approval_steps = $6, attachment_required = $7,
              active = $8, updated_at = $9, updated_by = $10, version = version + 1
        where tenant_id = $1 and id = $2 and version = $3 and deleted_at is null
        returning id`,
      [
        transaction.tenantId,
        state.id,
        expectedVersion,
        state.name.en,
        state.name.ar,
        [...state.approvalSteps],
        state.attachmentRequired,
        state.active,
        audit.updated_at,
        audit.updated_by,
      ],
    );
    return rows.length === 1;
  }

  public async types(
    transaction: Transaction,
    kind?: ClaimKind,
  ): Promise<readonly ClaimTypeState[]> {
    const rows = await transaction.execute<TypeRow>(
      `select ${TYPE_COLUMNS} from leave_claim_type t
        where t.tenant_id = $1 and t.deleted_at is null and ($2::text is null or t.kind = $2)
        order by t.kind, t.name_en`,
      [transaction.tenantId, kind ?? null],
    );
    return rows.map(toType);
  }

  public async typeById(transaction: Transaction, id: string): Promise<ClaimTypeState | undefined> {
    const rows = await transaction.execute<TypeRow>(
      `select ${TYPE_COLUMNS} from leave_claim_type t
        where t.tenant_id = $1 and t.id = $2 and t.deleted_at is null`,
      [transaction.tenantId, id],
    );
    const row = rows[0];

    return row === undefined ? undefined : toType(row);
  }

  public async insert(transaction: Transaction, claim: ClaimState): Promise<void> {
    await insertRow(transaction, 'leave_claim', claimValues(claim), claim.requestedAt);
  }

  public async update(
    transaction: Transaction,
    claim: ClaimState,
    expectedVersion: number,
  ): Promise<boolean> {
    const audit = auditForUpdate(new Date());
    const rows = await transaction.execute<{ readonly id: string }>(
      `update leave_claim
          set state = $4, updated_at = $5, updated_by = $6, version = version + 1
        where tenant_id = $1 and id = $2 and version = $3 and deleted_at is null
        returning id`,
      [
        transaction.tenantId,
        claim.id,
        expectedVersion,
        claim.state,
        audit.updated_at,
        audit.updated_by,
      ],
    );
    return rows.length === 1;
  }

  public async byId(transaction: Transaction, id: string): Promise<ClaimState | undefined> {
    const rows = await transaction.execute<ClaimRow>(
      `select ${CLAIM_COLUMNS} from leave_claim c
        where c.tenant_id = $1 and c.id = $2 and c.deleted_at is null`,
      [transaction.tenantId, id],
    );
    const row = rows[0];

    return row === undefined ? undefined : toClaim(row);
  }

  public async list(transaction: Transaction, filter: ClaimFilter): Promise<readonly ClaimState[]> {
    const rows = await transaction.execute<ClaimRow>(
      `select ${CLAIM_COLUMNS} from leave_claim c
        where c.tenant_id = $1 and c.deleted_at is null
          and ($2::uuid[] is null or c.employment_id = any($2::uuid[]))
          and ($3::text is null or c.state = $3)
          and ($5::text is null or c.kind = $5)
          and ($6::date is null or c.work_date = $6::date)
        order by c.work_date desc, c.id desc
        limit $4`,
      [
        transaction.tenantId,
        filter.employmentIds === undefined ? null : [...filter.employmentIds],
        filter.state ?? null,
        filter.limit,
        filter.kind ?? null,
        filter.workDate ?? null,
      ],
    );
    return rows.map(toClaim);
  }

  public async approvedOvertime(
    transaction: Transaction,
    employmentIds: readonly string[],
    window: { readonly from: string; readonly to: string; readonly limit: number },
  ): Promise<readonly ClaimState[]> {
    if (employmentIds.length === 0) return [];
    const rows = await transaction.execute<ClaimRow>(
      `select ${CLAIM_COLUMNS} from leave_claim c
        where c.tenant_id = $1 and c.deleted_at is null
          and c.employment_id = any($2::uuid[])
          and c.kind = 'overtime' and c.state = 'approved'
          and c.work_date between $3::date and $4::date
        order by c.work_date, c.id
        limit $5`,
      [transaction.tenantId, [...employmentIds], window.from, window.to, window.limit],
    );
    return rows.map(toClaim);
  }

  public async insertDecision(
    transaction: Transaction,
    decision: ClaimDecisionState,
  ): Promise<void> {
    await insertRow(
      transaction,
      'leave_claim_decision',
      {
        id: decision.id,
        tenant_id: decision.tenantId,
        claim_id: decision.claimId,
        sequence: decision.sequence,
        step: decision.step,
        decision: decision.decision,
        decided_by: decision.decidedBy,
        requested_by: decision.requestedBy,
        comment: decision.comment ?? null,
        decided_at: decision.decidedAt,
      },
      decision.decidedAt,
    );
  }

  public async decisions(
    transaction: Transaction,
    claimId: string,
  ): Promise<readonly ClaimDecisionState[]> {
    const rows = await transaction.execute<DecisionRow>(
      `select d.id, d.tenant_id, d.claim_id, d.sequence, d.step, d.decision, d.decided_by,
              d.requested_by, d.comment, d.decided_at
         from leave_claim_decision d
        where d.tenant_id = $1 and d.claim_id = $2 and d.deleted_at is null
        order by d.sequence`,
      [transaction.tenantId, claimId],
    );
    return rows.map(toDecision);
  }
}
