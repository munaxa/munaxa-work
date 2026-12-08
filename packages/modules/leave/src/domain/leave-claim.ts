import { accept, refuse, type LeaveRejection, type LeaveResult } from './leave-rejection.js';
import { isApprovalStep, type ApprovalStep, type Decision } from './leave-vocabulary.js';

/**
 * Overtime claims and reimbursement requests (owner ask, 2 Dec 2026: "under requests we should have
 * along side with hourly leaves and leaves, overtime, reimbursement"; ADR-0087).
 *
 * An employee asks, the steps the claim's type names decide in order (direct manager, then HR
 * officer by default), exactly as leave is decided (ADR-0085). Nothing here has a rate or an hourly
 * price. On 8 Dec 2026 the owner chose that payroll pays approved **overtime** on its own payslip
 * lines (ADR-0092, replacing "HR adds the money by hand"): Leave publishes the approved claims to
 * payroll's period read and the country pack prices them. Expense claims are still paid by hand.
 */

/**
 * `remote_work` is a day of work from home (owner, 8 Dec 2026: "work from home must not be a leave
 * type"): decided by the same steps, it takes no leave balance, the day is a working day, and on an
 * approved day the employee clocks in without the site area check.
 */
export const CLAIM_KINDS = ['overtime', 'expense', 'remote_work'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];

export const isClaimKind = (value: unknown): value is ClaimKind =>
  typeof value === 'string' && (CLAIM_KINDS as readonly string[]).includes(value);

export const CLAIM_STATES = ['pending_approval', 'approved', 'rejected', 'withdrawn'] as const;
export type ClaimStateName = (typeof CLAIM_STATES)[number];

/** Who may decide a claim. The company doctor has no business with overtime or a fuel receipt. */
export const CLAIM_STEPS: readonly ApprovalStep[] = ['line_manager', 'hr'];

export const DEFAULT_CLAIM_STEPS: readonly ApprovalStep[] = ['line_manager', 'hr'];

export interface BilingualName {
  readonly en: string;
  readonly ar: string;
}

export interface ClaimTypeState {
  readonly id: string;
  readonly tenantId: string;
  readonly kind: ClaimKind;
  readonly code: string;
  readonly name: BilingualName;
  readonly approvalSteps: readonly ApprovalStep[];
  readonly attachmentRequired: boolean;
  /** The currency an expense of this type is claimed in. Absent on overtime types. */
  readonly currency?: string;
  readonly active: boolean;
  readonly version: number;
}

export interface ClaimState {
  readonly id: string;
  readonly tenantId: string;
  readonly employmentId: string;
  readonly claimTypeId: string;
  readonly kind: ClaimKind;
  readonly workDate: string;
  /** Overtime only: minutes from midnight. */
  readonly startMinute?: number;
  readonly endMinute?: number;
  /** Expense only: a decimal string with the currency's own number of decimals. */
  readonly amount?: string;
  readonly currency?: string;
  readonly project?: string;
  readonly note?: string;
  readonly approvalSteps: readonly ApprovalStep[];
  readonly state: ClaimStateName;
  readonly requestedBy: string;
  readonly requestedAt: Date;
  readonly version: number;
}

export interface ClaimDecisionState {
  readonly id: string;
  readonly tenantId: string;
  readonly claimId: string;
  readonly sequence: number;
  readonly step: ApprovalStep;
  readonly decision: Decision;
  readonly decidedBy: string;
  readonly requestedBy: string;
  readonly comment?: string;
  readonly decidedAt: Date;
}

/** A refusal as a value, for a handler that has no result to carry it. */
export const claimRefusal = (reason: string): LeaveRejection => ({
  reason,
  messageKey: `leave.rejection.${reason}`,
});

/** At most this long in one overtime claim. A longer one is two claims, or a typing slip. */
export const MAX_OVERTIME_MINUTES = 16 * 60;

/** How far back a claim may be made. */
export const MAX_CLAIM_AGE_DAYS = 366;

const MAX_AMOUNT = 1_000_000;

/** The steps of a claim type: one or both of manager and HR, each once, in the order given. */
export const checkedClaimSteps = (
  steps: readonly unknown[],
): LeaveResult<readonly ApprovalStep[]> => {
  const chosen = steps.filter(isApprovalStep);

  if (
    chosen.length === 0 ||
    chosen.length !== steps.length ||
    new Set(chosen).size !== chosen.length ||
    chosen.some((step) => !CLAIM_STEPS.includes(step))
  ) {
    return refuse('claim_steps_invalid');
  }
  return accept(chosen);
};

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

const minuteOf = (wallClock: string | undefined): number | undefined => {
  const match = CLOCK.exec(wallClock ?? '');

  return match === null ? undefined : Number(match[1]) * 60 + Number(match[2]);
};

/** The from and to time of overtime, on one day. */
export const checkedOvertime = (
  startTime: string | undefined,
  endTime: string | undefined,
): LeaveResult<{ readonly startMinute: number; readonly endMinute: number }> => {
  const startMinute = minuteOf(startTime);
  const endMinute = minuteOf(endTime);

  if (
    startMinute === undefined ||
    endMinute === undefined ||
    endMinute <= startMinute ||
    endMinute - startMinute > MAX_OVERTIME_MINUTES
  ) {
    return refuse('claim_time_invalid');
  }
  return accept({ startMinute, endMinute });
};

/** How many decimals a currency is written with: JOD 3, USD 2, JPY 0. */
export const decimalsOf = (currency: string): number => {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
};

/** An amount, written with at most the currency's decimals, more than zero and within reason. */
export const checkedAmount = (
  amount: string | undefined,
  currency: string,
): LeaveResult<string> => {
  const decimals = decimalsOf(currency);
  const text = (amount ?? '').trim();
  const pattern =
    decimals === 0 ? /^\d{1,9}$/ : new RegExp(`^\\d{1,9}(\\.\\d{1,${String(decimals)}})?$`);

  if (!pattern.test(text)) return refuse('claim_amount_invalid');

  const value = Number(text);

  if (!(value > 0) || value > MAX_AMOUNT) return refuse('claim_amount_invalid');
  return accept(value.toFixed(decimals));
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A real date, not in the future and not older than a year. */
export const checkedClaimDate = (value: string | undefined, today: string): LeaveResult<string> => {
  const date = value ?? '';
  const parsed = DATE.test(date) ? Date.parse(`${date}T00:00:00Z`) : Number.NaN;

  if (Number.isNaN(parsed) || new Date(parsed).toISOString().slice(0, 10) !== date) {
    return refuse('claim_date_invalid');
  }

  const age = (Date.parse(`${today}T00:00:00Z`) - parsed) / 86_400_000;

  if (age < 0 || age > MAX_CLAIM_AGE_DAYS) return refuse('claim_date_invalid');
  return accept(date);
};

/** How far ahead a day of work from home may be asked for. */
export const MAX_REMOTE_DAYS_AHEAD = 92;

/** A day of work from home: a real date, asked up to three months ahead or a year back. */
export const checkedRemoteDate = (
  value: string | undefined,
  today: string,
): LeaveResult<string> => {
  const ahead = new Date(Date.parse(`${today}T00:00:00Z`) + MAX_REMOTE_DAYS_AHEAD * 86_400_000)
    .toISOString()
    .slice(0, 10);

  return checkedClaimDate(value, (value ?? '') > today ? ahead : today);
};

/** Free text an employee types: trimmed, bounded, and absent when empty. */
export const boundedText = (value: string | undefined, max: number): string | undefined => {
  const text = (value ?? '').trim().slice(0, max);

  return text === '' ? undefined : text;
};

/** The state a claim moves to after a decision, given how many steps it has. */
export const stateAfter = (
  claim: ClaimState,
  decision: Decision,
  decisionsSoFar: number,
): ClaimStateName => {
  if (decision === 'rejected') return 'rejected';
  return decisionsSoFar >= claim.approvalSteps.length ? 'approved' : 'pending_approval';
};

/** The usual types a company starts from; HR renames, re-routes or switches them off. */
export const USUAL_CLAIM_TYPES: readonly {
  readonly kind: ClaimKind;
  readonly code: string;
  readonly name: BilingualName;
}[] = [
  {
    kind: 'overtime',
    code: 'overtime-working-day',
    name: { en: 'Overtime on a working day', ar: 'عمل إضافي في يوم عمل' },
  },
  {
    kind: 'overtime',
    code: 'overtime-rest-day',
    name: { en: 'Overtime on a rest day', ar: 'عمل إضافي في يوم راحة' },
  },
  {
    kind: 'overtime',
    code: 'overtime-holiday',
    name: { en: 'Overtime on a public holiday', ar: 'عمل إضافي في عطلة رسمية' },
  },
  { kind: 'expense', code: 'business-travel', name: { en: 'Business travel', ar: 'سفر عمل' } },
  { kind: 'expense', code: 'hospitality', name: { en: 'Hospitality', ar: 'ضيافة' } },
  { kind: 'expense', code: 'vehicle-fuel', name: { en: 'Vehicle fuel', ar: 'وقود المركبة' } },
  {
    kind: 'expense',
    code: 'vehicle-maintenance',
    name: { en: 'Vehicle maintenance', ar: 'صيانة المركبة' },
  },
  {
    kind: 'expense',
    code: 'relocation',
    name: { en: 'Relocation and travel home', ar: 'الانتقال والسفر إلى الوطن' },
  },
  {
    kind: 'remote_work',
    code: 'work-from-home',
    name: { en: 'Work from home', ar: 'العمل من المنزل' },
  },
];

/**
 * Whether this job already has a day of work from home waiting or approved on this date: one day is
 * asked for once.
 */
export const sameRemoteDay = (claim: Pick<ClaimState, 'workDate'>, other: ClaimState): boolean =>
  other.kind === 'remote_work' &&
  (other.state === 'pending_approval' || other.state === 'approved') &&
  other.workDate === claim.workDate;

/** An ISO 4217 code the runtime knows, so a typo such as "JDO" is refused (review L-5). */
export const isKnownCurrency = (code: string): boolean =>
  /^[A-Z]{3}$/.test(code) && Intl.supportedValuesOf('currency').includes(code);

/**
 * Whether two overtime claims of one job cover the same minutes of the same day (review L-1). A
 * withdrawn or rejected claim no longer counts, so the time can be claimed again.
 */
export const overlapsOvertime = (
  claim: Pick<ClaimState, 'workDate' | 'startMinute' | 'endMinute'>,
  other: ClaimState,
): boolean =>
  other.kind === 'overtime' &&
  (other.state === 'pending_approval' || other.state === 'approved') &&
  other.workDate === claim.workDate &&
  (other.startMinute ?? 0) < (claim.endMinute ?? 0) &&
  (claim.startMinute ?? 0) < (other.endMinute ?? 0);
