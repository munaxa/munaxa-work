import { apiOutcome, type ApiOutcome } from '../shell/api-request';

/**
 * The three trails HR asks about (M-8): who was shown a government identifier, who changed pay by
 * hand, and who moved a leave balance by hand. Each is its own read behind its own permission, so a
 * person who may see one and not the others sees one section answered and two refused.
 */

export interface BilingualName {
  readonly en?: string;
  readonly ar?: string;
}

export interface DisclosureRecord {
  readonly disclosureId: string;
  readonly personId: string;
  readonly personName?: BilingualName;
  readonly identifierType: string;
  readonly actor: string;
  readonly actorName?: BilingualName;
  readonly disclosedAt: string;
}

export interface PayAdjustmentRecord {
  readonly adjustmentId: string;
  readonly employmentId: string;
  readonly adjustmentType: string;
  readonly effectiveFrom: string;
  readonly reasonCode?: string;
  readonly requestedBy: string;
  readonly recordedAt: string;
  readonly approvalState: string;
}

export interface LeaveAdjustmentRecord {
  readonly adjustmentId: string;
  readonly employmentId: string;
  readonly minutes: number;
  readonly effectiveOn: string;
  readonly reasonCode: string;
  readonly adjustedBy: string;
  readonly adjustedAt: string;
}

export interface Trail<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}

interface Paged<TItem> {
  readonly items?: readonly TItem[];
  readonly total?: number;
}

const trailOf = <TItem>(
  outcome: ApiOutcome<Paged<TItem> | readonly TItem[]>,
): Trail<TItem> | undefined => {
  if (outcome.kind !== 'ok') return undefined;
  const value = outcome.value;
  if (Array.isArray(value)) return { items: value, total: value.length };
  const paged = value as Paged<TItem>;
  const items = paged.items ?? [];
  return { items, total: paged.total ?? items.length };
};

export interface AuditWorkspace {
  readonly disclosures: Trail<DisclosureRecord> | undefined;
  readonly payAdjustments: Trail<PayAdjustmentRecord> | undefined;
  readonly leaveAdjustments: Trail<LeaveAdjustmentRecord> | undefined;
}

export const AUDIT_PATHS = {
  disclosures: '/audit/identifier-disclosures?page=1&size=50',
  payAdjustments: '/compensation/adjustments?page=1&size=50',
  leaveAdjustments: '/leave/adjustments?page=1&size=50',
} as const;

export const loadAuditWorkspace = async (): Promise<AuditWorkspace> => {
  const [disclosures, payAdjustments, leaveAdjustments] = await Promise.all([
    apiOutcome<Paged<DisclosureRecord>>(AUDIT_PATHS.disclosures),
    apiOutcome<Paged<PayAdjustmentRecord>>(AUDIT_PATHS.payAdjustments),
    apiOutcome<Paged<LeaveAdjustmentRecord>>(AUDIT_PATHS.leaveAdjustments),
  ]);
  return {
    disclosures: trailOf(disclosures),
    payAdjustments: trailOf(payAdjustments),
    leaveAdjustments: trailOf(leaveAdjustments),
  };
};

export const answeredNothing = (workspace: AuditWorkspace): boolean =>
  workspace.disclosures === undefined &&
  workspace.payAdjustments === undefined &&
  workspace.leaveAdjustments === undefined;
