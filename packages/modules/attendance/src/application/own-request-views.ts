/**
 * An employee's own requests to HR to fix a missed punch (owner, 10 Dec 2026), as they are shown
 * them, and the limits on sending one.
 */

/** Which missed punch an employee may ask HR to add. */
export const OWN_REQUEST_KINDS = ['clock_in', 'clock_out'] as const;
export type OwnRequestKind = (typeof OWN_REQUEST_KINDS)[number];

/** How far back, before today, an employee may ask HR to fix a missed punch (owner, 10 Dec). */
export const OWN_REQUEST_DAYS = 7;
/** How many requests an employee may send in one calendar month. */
export const OWN_REQUESTS_PER_MONTH = 5;
/** The reason code every employee request carries, so HR's lists and reports can tell them apart. */
export const OWN_REQUEST_REASON_CODE = 'employee_request';

export interface OwnRequestView {
  readonly correctionId: string;
  readonly attendanceDate: string;
  readonly punchKind: OwnRequestKind;
  readonly occurredAt: string;
  readonly reason: string;
  /** `requested` (waiting for HR), `applied` (HR approved, the punch is in), `rejected`, `withdrawn`. */
  readonly state: string;
  readonly requestedAt: string;
  readonly decidedAt?: string;
  /** What HR wrote when deciding, if anything. */
  readonly decisionNote?: string;
  readonly version: number;
}

export interface OwnRequestAllowance {
  readonly days: number;
  readonly perMonth: number;
  readonly usedThisMonth: number;
}

/** A request the employee made themselves: never a fix HR made directly. */
export const isOwnRequest = (
  one: {
    readonly requestedBy: string;
    readonly reasonCode: string;
    readonly kind: string;
    readonly appliedDirectly?: boolean;
  },
  actor: string,
): boolean =>
  one.requestedBy === actor &&
  one.reasonCode === OWN_REQUEST_REASON_CODE &&
  one.kind === 'add_event' &&
  one.appliedDirectly !== true;

/** The employee's own requests as they are shown them, newest first. */
export const ownRequestsOf = (
  corrections: readonly {
    readonly id: string;
    readonly employmentId: string;
    readonly attendanceDate: string;
    readonly kind: string;
    readonly state: string;
    readonly reasonCode: string;
    readonly justification: string;
    readonly requestedBy: string;
    readonly requestedAt: Date;
    readonly proposedKind?: string;
    readonly proposedOccurredAt?: Date;
    readonly decidedAt?: Date;
    readonly decisionNote?: string;
    readonly appliedDirectly?: boolean;
    readonly version: number;
  }[],
  own: string,
  actor: string,
  fromDate: string,
): readonly OwnRequestView[] =>
  corrections
    .filter(
      (one) =>
        one.employmentId === own &&
        isOwnRequest(one, actor) &&
        one.attendanceDate >= fromDate &&
        (OWN_REQUEST_KINDS as readonly string[]).includes(one.proposedKind ?? '') &&
        one.proposedOccurredAt !== undefined,
    )
    .map((one): OwnRequestView => ({
      correctionId: one.id,
      attendanceDate: one.attendanceDate,
      punchKind: one.proposedKind as OwnRequestKind,
      occurredAt: (one.proposedOccurredAt as Date).toISOString(),
      reason: one.justification,
      state: one.state,
      requestedAt: one.requestedAt.toISOString(),
      ...(one.decidedAt === undefined ? {} : { decidedAt: one.decidedAt.toISOString() }),
      ...(one.decisionNote === undefined ? {} : { decisionNote: one.decisionNote }),
      version: one.version,
    }))
    .sort((left, right) => right.requestedAt.localeCompare(left.requestedAt));
