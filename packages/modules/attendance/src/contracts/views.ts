import type { BilingualText } from '../domain/attendance-aggregate.js';
import type {
  CorrectionKind,
  CorrectionState,
  DayKind,
  DayState,
  EventKind,
  EventSource,
  ExceptionKind,
  ExceptionSeverity,
  ExceptionState,
  LeaveState,
  ShiftKind,
} from '../domain/attendance-vocabulary.js';

/**
 * What Attendance publishes. Nothing here exposes a table, a repository or an aggregate.
 *
 * Two absences are the design rather than an oversight.
 *
 * **No employment fact.** No employee number, no employment status, no contracted hours, no manager
 * and no person. A consumer asking whether somebody is employed is asking Employment, as at a date
 * (ADR-0051).
 *
 * **No money.** Not a rate, not a multiplier, not an amount. `overtimeCandidateMinutes` is a
 * candidate, and the word is load-bearing: what worked time is worth is Compensation's and
 * Payroll's (ADR-0054).
 */

export interface TimeEventView {
  readonly eventId: string;
  readonly employmentId: string;
  readonly kind: EventKind;
  readonly source: EventSource;
  readonly occurredAt: Date;
  /** Kept apart from `occurredAt` even when equal. A client's claim is not a fact. */
  readonly reportedAt: Date;
  readonly receivedAt: Date;
  readonly clockSkewSeconds: number;
  readonly capturedOffline: boolean;
  readonly zone: string;
  readonly attendanceDate: string;
  readonly supersedesEventId?: string;
  readonly deviceReference?: string;
  /**
   * The site a fingerprint punch came from: the name of the connection key its connector used
   * (owner, 22 Dec 2026: shown instead of "Captured offline"). Fingerprint punches only, and under
   * the same `attendance.event.read` rule as the device.
   */
  readonly siteName?: string;
  /**
   * Punch location evidence, present only where a tenant enabled capture and only to a caller
   * holding `attendance.event.read`. It is not an authoritative work location, there is no geofence
   * verdict beside it, and no sequence of these exists anywhere (ADR-0055).
   */
  readonly latitude?: number;
  readonly longitude?: number;
  readonly locationAccuracyMetres?: number;
  /**
   * The work site whose area this punch was checked inside (ADR-0084), under the same
   * `attendance.event.read` rule. A checked punch keeps this and no coordinates.
   */
  readonly workSiteId?: string;
  readonly note?: string;
  /** What an own punch was for, when not ordinary work: `hourly_leave` or `overtime`. */
  readonly purpose?: string;
}

export interface AttendanceDayView {
  readonly attendanceDayId: string;
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly zone: string;
  readonly dayKind: DayKind;
  readonly state: DayState;
  readonly expectedStartAt?: Date;
  readonly expectedEndAt?: Date;
  readonly expectedMinutes: number;
  readonly firstInAt?: Date;
  readonly lastOutAt?: Date;
  readonly workedMinutes: number;
  /** Before rounding (audit F6). */
  readonly rawWorkedMinutes: number;
  readonly nightMinutes: number;
  readonly breakMinutesTaken: number;
  readonly paidBreakMinutes: number;
  readonly regularCandidateMinutes: number;
  readonly overtimeCandidateMinutes: number;
  readonly unpaidMinutes: number;
  readonly absenceMinutes: number;
  /** `unknown` means Leave cannot yet be asked. It is not `none` (ADR-0056). */
  readonly leaveState: LeaveState;
  readonly leaveMinutes: number;
  readonly approvedAt?: Date;
  readonly approvedBy?: string;
  readonly lockedAt?: Date;
  /** Reserved for Workflow (Phase 16). Null today; a consumer must not read null as "not approved". */
  readonly approvalReference?: string;
  /** Which algorithm and which inputs produced this. What makes a disputed figure explainable. */
  readonly calculationVersion: number;
  readonly inputsDigest: string;
  readonly calculatedAt?: Date;
  /** Set when an input moved after the last calculation. A figure to recalculate, not to pay. */
  readonly inputsChangedAt?: Date;
  readonly version: number;
}

export interface AttendanceExceptionView {
  readonly exceptionId: string;
  readonly attendanceDayId: string;
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly kind: ExceptionKind;
  readonly severity: ExceptionSeverity;
  readonly state: ExceptionState;
  readonly minutes?: number;
  readonly resolutionReasonCode?: string;
  readonly resolvedAt?: Date;
  readonly resolvedBy?: string;
  /**
   * For a missing punch: the punch that has no partner, by its kind and time only, so the "To fix"
   * list can say "Clock in at 17:00 has no clock out" (owner test 20 Dec 2026). No device, place
   * or source: those stay behind the punch read.
   */
  readonly punch?: {
    readonly eventId: string;
    readonly kind: EventKind;
    readonly occurredAt: Date;
  };
  readonly version: number;
}

export interface AttendanceDaySnapshot {
  readonly day: AttendanceDayView;
  readonly events: readonly TimeEventView[];
  readonly exceptions: readonly AttendanceExceptionView[];
}

export interface ShiftView {
  readonly shiftId: string;
  readonly code: string;
  readonly name: BilingualText;
  readonly kind: ShiftKind;
  readonly startLocal: string;
  readonly endLocal: string;
  readonly crossesMidnight: boolean;
  readonly expectedMinutes: number;
  readonly graceInMinutes: number;
  readonly graceOutMinutes: number;
  readonly status: string;
  readonly versionNumber: number;
  readonly publishedBy?: string;
  /** The unpaid break, when the shift has one, so "Change" can show it (owner test 20 Dec 2026). */
  readonly breakStartLocal?: string;
  readonly breakEndLocal?: string;
  readonly version: number;
}

export interface ScheduleView {
  readonly scheduleId: string;
  readonly code: string;
  readonly name: BilingualText;
  /** The IANA zone its wall-clock times mean. Required, and the reason no location model is needed. */
  readonly zone: string;
  readonly cycleLengthDays: number;
  readonly cycleAnchorDate: string;
  readonly status: string;
  readonly versionNumber: number;
  /** Each working day's shift, so "Change" can show the rota as it is (owner test 20 Dec). */
  readonly placements?: readonly { readonly cyclePosition: number; readonly shiftId: string }[];
  readonly version: number;
}

/** One planned day of one person (owner test 20 Dec 2026, Shift roster report). */
export interface PlannedDayView {
  readonly date: string;
  /** A roster entry's kind (shift, rest, holiday, off_site), or `unscheduled` with no rota. */
  readonly kind: string;
  readonly shiftId?: string;
}

/** Who is planned on which shift, day by day, for at most a month. */
export interface PlanView {
  readonly from: string;
  readonly to: string;
  readonly people: readonly {
    readonly employmentId: string;
    readonly days: readonly PlannedDayView[];
  }[];
}

export interface RosterEntryView {
  readonly rosterEntryId: string;
  readonly employmentId: string;
  readonly onDate: string;
  readonly kind: string;
  readonly shiftId?: string;
  readonly reasonCode?: string;
  readonly version: number;
}

export interface CorrectionView {
  readonly correctionId: string;
  readonly employmentId: string;
  readonly attendanceDate: string;
  readonly kind: CorrectionKind;
  readonly state: CorrectionState;
  readonly targetEventId?: string;
  /** Which punch an added or moved one is (`clock_in`, `clock_out`, ...). */
  readonly proposedKind?: string;
  readonly proposedOccurredAt?: Date;
  readonly reasonCode: string;
  readonly justification: string;
  readonly requestedBy: string;
  readonly requestedAt: Date;
  readonly decidedBy?: string;
  readonly decidedAt?: Date;
  readonly resultingEventId?: string;
  readonly version: number;
}

/**
 * What Payroll reads, and the only shape it should.
 *
 * Frozen at creation and sequenced: a correction after a freeze produces the next sequence rather
 * than altering this one, so what was paid and what is now true are both still readable.
 *
 * `daysUnapproved` and `blockingExceptions` are on the contract rather than filtered out, so a
 * consumer decides visibly instead of being handed a silently incomplete month.
 */
export interface PayableSnapshotView {
  readonly snapshotId: string;
  readonly employmentId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly sequence: number;
  readonly frozenAt: Date;
  readonly frozenBy: string;
  readonly workedMinutes: number;
  /** Before rounding, worked inside the night window, and on rest days and holidays (audit). */
  readonly rawWorkedMinutes: number;
  readonly nightMinutes: number;
  readonly restDayWorkedMinutes: number;
  readonly holidayWorkedMinutes: number;
  readonly regularCandidateMinutes: number;
  readonly overtimeCandidateMinutes: number;
  /** Unpaid **break** minutes. Never absence; Payroll deducts `absenceMinutes` (audit C-2). */
  readonly unpaidMinutes: number;
  readonly absenceMinutes: number;
  readonly leaveMinutes: number;
  readonly leaveState: string;
  readonly daysTotal: number;
  readonly daysApproved: number;
  readonly daysUnapproved: number;
  readonly blockingExceptions: number;
  readonly calculationVersion: number;
  readonly inputsDigest: string;
  /** What each day contributed, in date order. */
  readonly days: readonly PayableSnapshotDayView[];
}

export interface PayableSnapshotDayView {
  readonly attendanceDate: string;
  readonly dayKind: string;
  readonly state: string;
  readonly expectedMinutes: number;
  readonly workedMinutes: number;
  readonly rawWorkedMinutes: number;
  readonly nightMinutes: number;
  readonly regularCandidateMinutes: number;
  readonly overtimeCandidateMinutes: number;
  readonly unpaidBreakMinutes: number;
  readonly absenceMinutes: number;
  readonly leaveMinutes: number;
  readonly leaveState: string;
  readonly calculationVersion: number;
  readonly inputsDigest: string;
}

export interface ImportBatchView {
  readonly batchId: string;
  readonly source: string;
  readonly sourceLabel?: string;
  readonly submittedAt: Date;
  readonly submittedBy: string;
  readonly rowsSubmitted: number;
  readonly rowsCreated: number;
  readonly rowsSkipped: number;
  readonly rowsFailed: number;
}

/** Counts for the daily screen, computed by the database rather than by loading rows. */
export interface AttendanceDashboardView {
  readonly onDate: string;
  readonly expected: number;
  readonly present: number;
  readonly absencePendingExplanation: number;
  readonly late: number;
  readonly openExceptions: number;
  readonly awaitingRecalculation: number;
  /** Open missed clock-ins and clock-outs on the two weeks before the day (owner, 9 Dec 2026). */
  readonly missedPunches?: number;
  /**
   * Asked with `planned`: people the shifts and rotas expect on the day who have no day yet, so not
   * in yet today, or absent on a past day nobody opened. Already counted in `expected`.
   */
  readonly expectedWithoutDay?: number;
  /** Who they are (employment ids), so the tile's list shows the same people as its figure. */
  readonly withoutDay?: readonly string[];
}

/**
 * A work site and the clock-in rules, as the set-up screen reads them (ADR-0084). Read only by
 * holders of `attendance.policy.manage`; an employee is told only whether their clock-in is checked.
 */
export interface WorkSiteView {
  readonly id: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusMetres: number;
  readonly active: boolean;
  readonly version: number;
}

export interface SiteRuleView {
  readonly employmentId: string;
  readonly mode: 'site' | 'remote';
  readonly siteId?: string;
  readonly version: number;
}

export interface WorkSitesView {
  /** Whether any active site exists. Without one, nobody's clock-in is checked. */
  readonly checking: boolean;
  readonly sites: readonly WorkSiteView[];
  readonly rules: readonly SiteRuleView[];
}
