import type {
  ClaimDecisionState,
  ClaimKind,
  ClaimState,
  ClaimStateName,
  ClaimTypeState,
} from '../domain/leave-claim.js';
import type { Decision } from '../domain/leave-vocabulary.js';
import {
  asNumber,
  asVersion,
  civilDateColumn,
  orNull,
  orUndefined,
  stepsOf,
} from './row-writer.js';

/** The rows of the claim tables and their mapping to state (ADR-0087). */

/** The given values without the absent ones, so an optional property is left out, not undefined. */
const present = <TValues extends Record<string, unknown>>(
  values: TValues,
): { [K in keyof TValues]?: Exclude<TValues[K], undefined> } =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as {
    [K in keyof TValues]?: Exclude<TValues[K], undefined>;
  };

const numberOrUndefined = (value: number | string | null): number | undefined =>
  value === null ? undefined : asNumber(value);

export interface TypeRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly kind: string;
  readonly code: string;
  readonly name_en: string;
  readonly name_ar: string;
  readonly approval_steps: readonly string[];
  readonly attachment_required: boolean;
  readonly currency: string | null;
  readonly active: boolean;
  readonly version: number | string;
}

export interface ClaimRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly employment_id: string;
  readonly claim_type_id: string;
  readonly kind: string;
  readonly work_date: string;
  readonly start_minute: number | string | null;
  readonly end_minute: number | string | null;
  readonly amount: string | null;
  readonly currency: string | null;
  readonly project: string | null;
  readonly note: string | null;
  readonly approval_steps: readonly string[];
  readonly state: string;
  readonly requested_by: string;
  readonly requested_at: Date;
  readonly version: number | string;
}

export interface DecisionRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly claim_id: string;
  readonly sequence: number | string;
  readonly step: string;
  readonly decision: string;
  readonly decided_by: string;
  readonly requested_by: string;
  readonly comment: string | null;
  readonly decided_at: Date;
}

export const TYPE_COLUMNS = `t.id, t.tenant_id, t.kind, t.code, t.name_en, t.name_ar, t.approval_steps,
  t.attachment_required, t.currency, t.active, t.version`;

export const CLAIM_COLUMNS = `c.id, c.tenant_id, c.employment_id, c.claim_type_id, c.kind,
  ${civilDateColumn('c.work_date', 'work_date')}, c.start_minute, c.end_minute, c.amount::text as amount,
  c.currency, c.project, c.note, c.approval_steps, c.state, c.requested_by, c.requested_at, c.version`;

export const toType = (row: TypeRow): ClaimTypeState => ({
  id: row.id,
  tenantId: row.tenant_id,
  kind: row.kind as ClaimKind,
  code: row.code,
  name: { en: row.name_en, ar: row.name_ar },
  approvalSteps: stepsOf(row.approval_steps),
  attachmentRequired: row.attachment_required,
  ...present({ currency: orUndefined(row.currency)?.trim() }),
  active: row.active,
  version: asVersion(row.version),
});

export const toClaim = (row: ClaimRow): ClaimState => ({
  id: row.id,
  tenantId: row.tenant_id,
  employmentId: row.employment_id,
  claimTypeId: row.claim_type_id,
  kind: row.kind as ClaimKind,
  workDate: row.work_date,
  ...present({
    startMinute: numberOrUndefined(row.start_minute),
    endMinute: numberOrUndefined(row.end_minute),
    amount: orUndefined(row.amount),
    currency: orUndefined(row.currency)?.trim(),
    project: orUndefined(row.project),
    note: orUndefined(row.note),
  }),
  approvalSteps: stepsOf(row.approval_steps),
  state: row.state as ClaimStateName,
  requestedBy: row.requested_by,
  requestedAt: row.requested_at,
  version: asVersion(row.version),
});

export const toDecision = (row: DecisionRow): ClaimDecisionState => ({
  id: row.id,
  tenantId: row.tenant_id,
  claimId: row.claim_id,
  sequence: asNumber(row.sequence),
  step: stepsOf([row.step])[0] ?? 'hr',
  decision: row.decision as Decision,
  decidedBy: row.decided_by,
  requestedBy: row.requested_by,
  ...present({ comment: orUndefined(row.comment) }),
  decidedAt: row.decided_at,
});

/** The columns of a new claim. */
export const claimValues = (claim: ClaimState): Record<string, unknown> => ({
  id: claim.id,
  tenant_id: claim.tenantId,
  employment_id: claim.employmentId,
  claim_type_id: claim.claimTypeId,
  kind: claim.kind,
  work_date: claim.workDate,
  start_minute: orNull(claim.startMinute),
  end_minute: orNull(claim.endMinute),
  amount: orNull(claim.amount),
  currency: orNull(claim.currency),
  project: orNull(claim.project),
  note: orNull(claim.note),
  approval_steps: [...claim.approvalSteps],
  state: claim.state,
  requested_by: claim.requestedBy,
  requested_at: claim.requestedAt,
});
