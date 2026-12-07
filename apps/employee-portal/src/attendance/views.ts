/**
 * What `GET /me/attendance` answers with, as this website reads it. Written out rather than imported
 * because the portal does not depend on the Attendance module; dates arrive as ISO strings.
 */
export interface OwnDay {
  readonly attendanceDate: string;
  readonly dayKind: string;
  readonly state: string;
  readonly expectedMinutes: number;
  readonly firstInAt?: string;
  readonly lastOutAt?: string;
  readonly workedMinutes: number;
  readonly absenceMinutes: number;
  readonly leaveState: string;
  readonly leaveMinutes: number;
}

export interface OwnPunch {
  readonly kind: string;
  readonly purpose?: string;
  readonly occurredAt: string;
  readonly attendanceDate: string;
}

export interface OwnAttendance {
  readonly linked: boolean;
  readonly today: string;
  readonly zone: string;
  readonly fromDate: string;
  readonly toDate: string;
  readonly days: readonly OwnDay[];
  readonly recentPunches: readonly OwnPunch[];
}
