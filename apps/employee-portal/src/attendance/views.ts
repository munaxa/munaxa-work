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
  /** Minutes late past the grace HR set (owner, 16 Dec 2026). Absent when on time. */
  readonly lateMinutes?: number;
  /** Minutes left early past the grace HR set. Absent when the day ran to its end. */
  readonly earlyLeaveMinutes?: number;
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
  /** Days of the last two weeks with a clock-in or clock-out missing that HR has not fixed yet. */
  readonly missedPunches?: readonly OwnMissedPunch[];
  /** Punches HR fixed on the reader's days in the last month. */
  readonly recentFixes?: readonly OwnFix[];
  /** The reader's own requests to HR to fix a missed punch, newest first. */
  readonly ownRequests?: readonly OwnRequest[];
  readonly requestAllowance?: OwnRequestAllowance;
}

export interface OwnMissedPunch {
  readonly attendanceDate: string;
  readonly kind: 'missing_clock_in' | 'missing_clock_out';
}

export interface OwnFix {
  readonly attendanceDate: string;
  readonly kind: 'add_event' | 'amend_event' | 'remove_event';
  readonly punchKind?: string;
  readonly occurredAt?: string;
  readonly fixedAt: string;
}

/** The reader's own request to HR to add a missed punch (owner, 10 Dec 2026). */
export interface OwnRequest {
  readonly correctionId: string;
  readonly attendanceDate: string;
  readonly punchKind: 'clock_in' | 'clock_out';
  readonly occurredAt: string;
  readonly reason: string;
  readonly state: string;
  readonly requestedAt: string;
  readonly decidedAt?: string;
  readonly decisionNote?: string;
  readonly version: number;
}

export interface OwnRequestAllowance {
  readonly days: number;
  readonly perMonth: number;
  readonly usedThisMonth: number;
}
