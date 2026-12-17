/** HR's "checked" tick on one result of a pay run (owner, 17 Dec 2026). No pay figures. */
export interface PayrollResultCheckView {
  readonly payrollResultId: string;
  readonly payrollRunId: string;
  readonly checkedBy: string;
  readonly checkedAt: string;
}
