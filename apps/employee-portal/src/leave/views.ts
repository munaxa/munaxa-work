/**
 * The shapes the self-service API answers with, as this portal reads them.
 *
 * Imported as types from Leave's published contracts where Leave publishes one, so a change to the
 * contract is a compile error here rather than a blank cell.
 */
import type { LeaveBalanceView, LeaveRequestView, LeaveTypeView } from '@work/leave';

export type { LeaveBalanceView, LeaveRequestView, LeaveTypeView };

export interface EmploymentSummary {
  readonly employmentId: string;
  readonly employmentNumber?: string;
  readonly name?: Readonly<Record<string, string>>;
}

export interface MyProfile {
  readonly employment?: EmploymentSummary;
  readonly manager?: EmploymentSummary;
  readonly directReports: number;
}

export interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total: number;
}
