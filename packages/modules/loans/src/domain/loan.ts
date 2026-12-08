/**
 * A loan or salary advance as HR recorded it (owner, 8 Dec 2026: "HR records loans, payroll
 * deducts").
 *
 * The terms are fixed at recording: an amount, a number of monthly instalments and the first month.
 * The instalment is the amount divided by the count, rounded **up** to the smallest unit, so the
 * loan is repaid in at most that many months and the last instalment is the remainder (AD-003: one
 * deterministic schedule). Nothing here holds a balance: what was repaid is Payroll's finalized
 * loan lines, and what is still owed is derived from them (AD-004, AD-005).
 */

export const LOAN_KINDS = ['loan', 'advance'] as const;
export type LoanKind = (typeof LOAN_KINDS)[number];

export const LOAN_STATES = ['active', 'cancelled'] as const;
export type LoanState = (typeof LOAN_STATES)[number];

export const MAX_INSTALMENTS = 120;
export const MAX_NOTE = 300;
/** A sanity bound, far above any salary loan: 10^13 minor units. */
export const MAX_AMOUNT_MINOR = 10_000_000_000_000n;

export interface Money {
  readonly amountMinor: bigint;
  readonly currencyCode: string;
  readonly currencyExponent: number;
}

export interface LoanRecord {
  readonly loanId: string;
  readonly employmentId: string;
  readonly kind: LoanKind;
  readonly amount: Money;
  readonly instalmentCount: number;
  readonly instalmentMinor: bigint;
  /** `YYYY-MM`: the first month payroll takes an instalment. */
  readonly firstPeriod: string;
  readonly note?: string;
  readonly state: LoanState;
  readonly recordedAt: Date;
  readonly recordedBy: string;
  readonly cancelledAt?: Date;
  readonly cancelledBy?: string;
  readonly cancelReason?: string;
  readonly version: number;
}

export type Checked<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: string };

const ok = <T>(value: T): Checked<T> => ({ ok: true, value });
const no = <T>(reason: string): Checked<T> => ({ ok: false, reason });

export interface LoanInput {
  readonly kind: string;
  readonly currencyCode: string;
  readonly amount: string;
  readonly instalmentCount: number;
  readonly firstPeriod: string;
  readonly note?: string;
}

export interface CheckedTerms {
  readonly kind: LoanKind;
  readonly amount: Money;
  readonly instalmentCount: number;
  readonly instalmentMinor: bigint;
  readonly firstPeriod: string;
  readonly note?: string;
}

/** The terms, checked: each failure is a catalogue key under `loans.rejection`. */
export const checkedTerms = (input: LoanInput): Checked<CheckedTerms> => {
  if (!(LOAN_KINDS as readonly string[]).includes(input.kind)) return no('loan_kind_unknown');
  const amount = checkedAmount(input.currencyCode, input.amount);
  if (!amount.ok) return amount;
  const count = input.instalmentCount;
  const note = input.note?.trim();
  const refusal = scheduleRefusal(count, input.firstPeriod, note);
  if (refusal !== undefined) return no(refusal);
  return ok({
    kind: input.kind as LoanKind,
    amount: amount.value,
    instalmentCount: count,
    instalmentMinor: instalmentOf(amount.value.amountMinor, count),
    firstPeriod: input.firstPeriod,
    ...(note === undefined || note === '' ? {} : { note }),
  });
};

const scheduleRefusal = (
  count: number,
  firstPeriod: string,
  note: string | undefined,
): string | undefined => {
  if (!Number.isInteger(count) || count < 1 || count > MAX_INSTALMENTS) {
    return 'loan_instalments_invalid';
  }
  if (!isMonth(firstPeriod)) return 'loan_first_period_invalid';
  if (note !== undefined && note.length > MAX_NOTE) return 'loan_note_too_long';
  return undefined;
};

const checkedAmount = (currencyCode: string, amount: string): Checked<Money> => {
  const exponent = currencyExponentOf(currencyCode);
  if (exponent === undefined) return no('loan_currency_unknown');
  const amountMinor = minorOf(amount, exponent);
  if (amountMinor === undefined || amountMinor <= 0n || amountMinor > MAX_AMOUNT_MINOR) {
    return no('loan_amount_invalid');
  }
  return ok({ amountMinor, currencyCode, currencyExponent: exponent });
};

/** The amount divided by the count, rounded up: at most `count` months, the last one smaller. */
export const instalmentOf = (amountMinor: bigint, count: number): bigint =>
  (amountMinor + BigInt(count) - 1n) / BigInt(count);

/** ISO 4217 minor units, as the runtime's currency data states them (JOD 3, USD 2, JPY 0). */
export const currencyExponentOf = (code: string): number | undefined => {
  if (!/^[A-Z]{3}$/.test(code)) return undefined;
  try {
    const digits = new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
    }).resolvedOptions().maximumFractionDigits;
    return digits !== undefined && digits >= 0 && digits <= 4 ? digits : undefined;
  } catch {
    return undefined;
  }
};

/** `"1250.5"` at exponent 3 → `1250500n`. More decimals than the currency has is refused. */
export const minorOf = (amount: string, exponent: number): bigint | undefined => {
  const match = /^(\d{1,14})(?:\.(\d+))?$/.exec(amount.trim());
  if (match === null) return undefined;
  const fraction = match[2] ?? '';
  if (fraction.length > exponent) return undefined;
  return BigInt(`${match[1] ?? '0'}${fraction.padEnd(exponent, '0')}`);
};

const isMonth = (value: string): boolean => {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return year >= 2000 && year <= 2100 && month >= 1 && month <= 12;
};

/** The month after `YYYY-MM`. */
export const nextMonth = (month: string): string => {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return number === 12
    ? `${String(year + 1)}-01`
    : `${String(year)}-${String(number + 1).padStart(2, '0')}`;
};

/** One finalized repayment, as Payroll states it. */
export interface Repayment {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly amountMinor: bigint;
}

export interface ScheduleLine {
  readonly period: string;
  readonly amountMinor: bigint;
}

export interface LoanPosition {
  readonly repaidMinor: bigint;
  readonly remainingMinor: bigint;
  /** What is still to come, month by month, at the recorded instalment. */
  readonly upcoming: readonly ScheduleLine[];
}

/**
 * Where a loan stands: repaid, still owed, and the months still to come. The months to come start
 * after the last month repaid, or at the first month when nothing was. Payroll may take less in a
 * month (the Art. 47 cap, or a month's pay too small), which moves the rest on; this is the
 * schedule as recorded, not a promise of the dates.
 */
export const positionOf = (
  loan: Pick<LoanRecord, 'amount' | 'instalmentMinor' | 'firstPeriod' | 'state'>,
  repayments: readonly Repayment[],
): LoanPosition => {
  const repaidMinor = repayments.reduce((total, repayment) => total + repayment.amountMinor, 0n);
  const remainingMinor = maxZero(loan.amount.amountMinor - repaidMinor);
  if (loan.state !== 'active' || remainingMinor === 0n) {
    return { repaidMinor, remainingMinor, upcoming: [] };
  }
  const last = repayments
    .map((repayment) => repayment.periodStart.slice(0, 7))
    .sort()
    .at(-1);
  let period = last === undefined || last < loan.firstPeriod ? loan.firstPeriod : nextMonth(last);
  let left = remainingMinor;
  const upcoming: ScheduleLine[] = [];
  while (left > 0n && upcoming.length < MAX_INSTALMENTS) {
    const amountMinor = left < loan.instalmentMinor ? left : loan.instalmentMinor;
    upcoming.push({ period, amountMinor });
    left -= amountMinor;
    period = nextMonth(period);
  }
  return { repaidMinor, remainingMinor, upcoming };
};

const maxZero = (value: bigint): bigint => (value < 0n ? 0n : value);
