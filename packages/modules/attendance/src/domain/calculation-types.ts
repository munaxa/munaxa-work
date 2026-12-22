import type { PolicyState } from './attendance-policy-types.js';
import type {
  DayKind,
  ExceptionKind,
  ExceptionSeverity,
  LeaveState,
} from './attendance-vocabulary.js';
import type { PairableEvent } from './pairing.js';
import type { SegmentState, ShiftState } from './shift.js';
import type { RosterEntryState } from './roster-entry.js';

/** What the calculation reads and writes. Apart from it, so its helpers can share the shapes. */

export interface Expectation {
  readonly dayKind: DayKind;
  readonly zone: string;
  readonly shift?: ShiftState;
  readonly segments: readonly SegmentState[];
  readonly rosterEntry?: RosterEntryState;
  readonly scheduleId?: string;
  readonly scheduleVersion?: number;
}

export interface LeaveOverlay {
  readonly state: LeaveState;
  readonly minutes: number;
  /**
   * Leave covers the whole day. Its minutes are then the day's *expected* minutes, worked out in
   * the same calculation, so the first calculation of a day already knows them (audit H-1).
   */
  readonly fullDay?: boolean;
  /**
   * Where each approved part-day leave sits (owner, 22 Dec 2026). A day runs from its first punch to
   * its last, so leave taken in the middle of it is taken off the worked time by these windows.
   */
  readonly pieces?: readonly LeavePiece[];
}

export interface LeavePiece {
  readonly minutes: number;
  readonly half?: 'first' | 'second';
  readonly startLocal?: string;
}

export interface CalculationInput {
  readonly attendanceDate: string;
  readonly events: readonly PairableEvent[];
  readonly expectation: Expectation;
  readonly policy: PolicyState;
  readonly leave: LeaveOverlay;
  /** True when the day was already signed off. A late event then asks a human rather than voiding it. */
  readonly wasApproved: boolean;
  /** When it was signed off. Only an event *received* after this is a late event (audit M). */
  readonly approvedAt?: Date;
  /** Minutes already worked earlier in the same week, for the weekly limit. */
  readonly weekWorkedBeforeMinutes?: number;
  /** False on a date outside the employment: nothing is expected, and a punch there is refused. */
  readonly employed?: boolean | undefined;
}

export interface DetectedException {
  readonly kind: ExceptionKind;
  readonly severity: ExceptionSeverity;
  readonly minutes?: number;
  readonly detail?: string;
}

export interface CalculationResult {
  readonly dayKind: DayKind;
  readonly expectedStartAt?: Date;
  readonly expectedEndAt?: Date;
  readonly expectedMinutes: number;
  readonly expectedBreakMinutes: number;
  readonly firstInAt?: Date;
  readonly lastOutAt?: Date;
  readonly workedMinutes: number;
  /** Worked minutes before any rounding: the figure a rounding dispute is settled against (F6). */
  readonly rawWorkedMinutes: number;
  /** Worked minutes inside the policy's night window. 0 when it sets none. */
  readonly nightMinutes: number;
  readonly breakMinutesTaken: number;
  readonly paidBreakMinutes: number;
  readonly regularCandidateMinutes: number;
  readonly overtimeCandidateMinutes: number;
  /**
   * Unpaid **break** minutes: punched, or scheduled and deducted. Never absence. Payroll reads
   * `absenceMinutes` for time not worked (audit C-2).
   */
  readonly unpaidMinutes: number;
  readonly absenceMinutes: number;
  readonly leaveState: LeaveState;
  readonly leaveMinutes: number;
  readonly exceptions: readonly DetectedException[];
  readonly calculationVersion: number;
  readonly inputsDigest: string;
}

export interface Window {
  readonly from: Date;
  readonly to: Date;
}

export interface Bounds {
  readonly instants: { readonly expectedStartAt?: Date; readonly expectedEndAt?: Date };
  readonly expectedMinutes: number;
  readonly expectedBreakMinutes: number;
  /** The scheduled unpaid breaks, as instants, for the unpunched-break deduction. */
  readonly unpaidBreakWindows: readonly Window[];
}
