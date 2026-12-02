/**
 * The shapes the team API answers with, as this portal reads them. Leave's published contracts
 * where Leave publishes one, so a contract change is a compile error here.
 */
import type { ClaimView, LeaveRequestView, LeaveTypeView } from '@work/leave';

export type { ClaimView, LeaveRequestView, LeaveTypeView };

export interface EmploymentSummary {
  readonly employmentId: string;
  readonly employmentNumber?: string;
  readonly name?: { readonly en?: string; readonly ar?: string };
}

export interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total?: number;
}
