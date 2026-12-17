import type { Transaction } from '@work/kernel';

import type { DeductionDefinitionState } from '../domain/deductions.js';
import type { ApprovalDecisionState } from '../domain/payroll-approval.js';
import type { PayrollAdjustmentState } from '../domain/payroll-adjustment.js';
import type { PayrollGroupState } from '../domain/payroll-group.js';
import type {
  DeductionLine,
  EarningLine,
  PayrollExceptionState,
  PayrollResultState,
} from '../domain/payroll-lines.js';
import type { AccountingLine, PaymentInstruction } from '../domain/payroll-outputs.js';
import type { PayrollPeriodState } from '../domain/payroll-period.js';
import type { PayrollRunState } from '../domain/payroll-run.js';
import type { EmploymentSnapshot } from '../domain/payroll-snapshot.js';
import type { StatutoryProfileFacts, StatutoryProfileRecord } from '../domain/statutory-profile.js';
import type { BankAccountStore } from './bank-account-port.js';
import type { ProvidentFundStore } from './provident-fund-port.js';
import type { CompanyLogoStore } from './company-logo-port.js';
import type { ResultCheckStore } from './result-check-port.js';
import type { LoanRepaymentStore } from './loan-repayment-port.js';
import type { ReviewStore } from './review-port.js';

/**
 * What the application layer needs from persistence, stated as interfaces it owns.
 *
 * The dependency points inward: the application declares what it needs and infrastructure
 * implements it, which is what lets every use case here be tested against fakes with no database
 * present. Every method takes the `Transaction`, so a use case cannot accidentally read outside the
 * unit of work it is writing in.
 *
 * Several stores are **deliberately narrower than the rest**. `SnapshotStore`, `ResultStore`,
 * `EarningLineStore`, `DeductionLineStore`, `DecisionStore`, `ReconciliationStore`,
 * `AccountingStore` and `PaymentStore` offer inserts, reads and a `finalize` — and **no general
 * `update` and no `remove`**. A payslip somebody disputes is explained by those rows, and the
 * cheapest guarantee that nobody rewrote one is to have no method that could. The database refuses
 * it too (ADR-0066); this is the same rule expressed where a developer meets it first.
 *
 * The writes are **batched** throughout: `insertMany` rather than `insert` in a loop. At a hundred
 * thousand employments the difference is not a percentage.
 */

export interface Paged {
  readonly limit: number;
  readonly offset: number;
}

export interface Page<TState> {
  readonly items: readonly TState[];
  readonly total: number;
}

export interface GroupStore {
  byId(transaction: Transaction, id: string): Promise<PayrollGroupState | undefined>;
  byCode(transaction: Transaction, code: string): Promise<PayrollGroupState | undefined>;
  all(transaction: Transaction): Promise<readonly PayrollGroupState[]>;
  insert(transaction: Transaction, state: PayrollGroupState): Promise<void>;
  update(transaction: Transaction, state: PayrollGroupState, expected: number): Promise<void>;
}

export interface DeductionDefinitionStore {
  byId(transaction: Transaction, id: string): Promise<DeductionDefinitionState | undefined>;
  forGroup(transaction: Transaction, groupId: string): Promise<readonly DeductionDefinitionState[]>;
  insert(transaction: Transaction, state: DeductionDefinitionState): Promise<void>;
  update(
    transaction: Transaction,
    state: DeductionDefinitionState,
    expected: number,
  ): Promise<void>;
}

export interface PeriodStore {
  byId(transaction: Transaction, id: string): Promise<PayrollPeriodState | undefined>;
  forGroup(transaction: Transaction, groupId: string): Promise<readonly PayrollPeriodState[]>;
  page(transaction: Transaction, paged: Paged): Promise<Page<PayrollPeriodState>>;
  insert(transaction: Transaction, state: PayrollPeriodState): Promise<void>;
  update(transaction: Transaction, state: PayrollPeriodState, expected: number): Promise<void>;
}

export interface RunStore {
  byId(transaction: Transaction, id: string): Promise<PayrollRunState | undefined>;
  forPeriod(transaction: Transaction, periodId: string): Promise<readonly PayrollRunState[]>;
  page(transaction: Transaction, paged: Paged): Promise<Page<PayrollRunState>>;
  insert(transaction: Transaction, state: PayrollRunState): Promise<void>;
  update(transaction: Transaction, state: PayrollRunState, expected: number): Promise<void>;
  /** Stamps `finalized_at` across every row of the run, in one statement per table. */
  finalize(transaction: Transaction, runId: string, moment: Date): Promise<void>;
}

/** Where an employment's cost belongs, as the snapshot recorded it. Both may legitimately be absent. */
export interface CostAllocation {
  readonly costCenterId?: string;
  readonly unitId?: string;
}

/**
 * Statutory profiles: **append and read, never update**. A new version is a new row; `append`
 * answers `false` when that version already exists, which is a concurrent edit the caller refuses.
 */
export interface StatutoryProfileStore {
  current(
    transaction: Transaction,
    employmentId: string,
    countryCode: string,
  ): Promise<StatutoryProfileRecord | undefined>;
  /** The latest version per country for each employment, for a whole batch in one statement. */
  currentFor(
    transaction: Transaction,
    employmentIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly StatutoryProfileFacts[]>>;
  append(transaction: Transaction, record: StatutoryProfileRecord): Promise<boolean>;
}

export interface SnapshotStore {
  forRun(transaction: Transaction, runId: string): Promise<readonly EmploymentSnapshot[]>;
  forEmployment(
    transaction: Transaction,
    runId: string,
    employmentId: string,
  ): Promise<EmploymentSnapshot | undefined>;
  /** The digests as stored, for reconciliation to compare without loading the payloads. */
  digestsFor(transaction: Transaction, runId: string): Promise<ReadonlyMap<string, StoredDigests>>;
  insertMany(
    transaction: Transaction,
    runId: string,
    snapshots: readonly EmploymentSnapshot[],
  ): Promise<void>;
  /**
   * Removes the snapshots a named set of employments produced in this run.
   *
   * Called before every batch's inserts, for the same reason the result store has one: a
   * recalculation must **replace** what it consumed rather than insert alongside it, or
   * `payroll_input_snapshot_unique_idx` raises 23505 and — worse, where a fake does not enforce
   * that index — the persisted snapshot stops matching the result it explains, which is the
   * property the whole reproducibility argument rests on.
   */
  clearEmployments(
    transaction: Transaction,
    runId: string,
    employmentIds: readonly string[],
  ): Promise<void>;

  /**
   * The cost allocation for every employment in a run, in **one** query.
   *
   * Finalization needs a cost centre and a unit per result, and it used to ask for each employment's
   * whole snapshot one at a time — a hundred thousand round trips for a hundred thousand people,
   * which the benchmark measured at 71 seconds against a 20-second budget. This projects the two
   * fields it actually needs, so the cost is one statement and a small map rather than a round trip
   * and a compensation blob per person.
   */
  allocationsFor(
    transaction: Transaction,
    runId: string,
  ): Promise<ReadonlyMap<string, CostAllocation>>;
}

export interface StoredDigests {
  readonly employmentVersion?: number;
  readonly compensationDigest?: string;
  readonly attendanceDigest?: string;
  readonly attendanceSequence?: number;
  readonly leaveDigest?: string;
  readonly snapshotDigest: string;
}

export interface ResultStore {
  byId(transaction: Transaction, id: string): Promise<PayrollResultState | undefined>;
  forRun(transaction: Transaction, runId: string, paged: Paged): Promise<Page<PayrollResultState>>;
  forEmployment(
    transaction: Transaction,
    runId: string,
    employmentId: string,
  ): Promise<readonly PayrollResultState[]>;
  /**
   * One employment's **finalized** results, most recent first, at most `limit`.
   *
   * What the employee portal lists as "my payslips". Only finalized figures: a draft calculation is
   * not yet what somebody will be paid, and showing it would announce a figure that may change.
   */
  finalizedForEmployment(
    transaction: Transaction,
    employmentId: string,
    limit: number,
  ): Promise<readonly PayrollResultState[]>;
  insertMany(transaction: Transaction, results: readonly PayrollResultState[]): Promise<void>;
  /** Removes the results of a run **that is not finalized**, so a recalculation can replace them. */
  clearRun(transaction: Transaction, runId: string): Promise<void>;
  /**
   * Removes the rows a **named set of employments** produced in this run, so a recalculation
   * replaces them instead of inserting alongside them.
   *
   * Called before every batch's inserts. On a first pass it matches nothing; on a recalculation it
   * is what stops `payroll_result_unique_idx` being violated and — where a fake does not enforce
   * that index — what stops one person holding two results for one run. Narrow by design (D-14):
   * an employment that did not go stale is never touched.
   */
  clearEmployments(
    transaction: Transaction,
    runId: string,
    employmentIds: readonly string[],
  ): Promise<void>;
}

export interface EarningLineStore {
  forResult(transaction: Transaction, resultId: string): Promise<readonly EarningLine[]>;
  /**
   * The overtime claims already paid to these employments: claim ids on the lines of finalized
   * runs that were not reversed. A claim in it is never paid twice (security review L-1).
   */
  paidClaimIds(
    transaction: Transaction,
    employmentIds: readonly string[],
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>>;
  /**
   * Claim ids on this run's lines that a finalized, unreversed run already paid (review N-2).
   * Serializes the tenant's finalizations for the rest of the transaction.
   */
  claimsPaidElsewhere(transaction: Transaction, payrollRunId: string): Promise<readonly string[]>;
  insertMany(
    transaction: Transaction,
    runId: string,
    lines: readonly ResultLine<EarningLine>[],
  ): Promise<void>;
  clearRun(transaction: Transaction, runId: string): Promise<void>;
  /** As `clearRun`, for a named set of employments only. Called before every batch's inserts. */
  clearEmployments(
    transaction: Transaction,
    runId: string,
    employmentIds: readonly string[],
  ): Promise<void>;
}

export interface DeductionLineStore {
  forResult(transaction: Transaction, resultId: string): Promise<readonly DeductionLine[]>;
  /** The lines of several results in one read, by result. A result with none is absent. */
  forResults(
    transaction: Transaction,
    resultIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly DeductionLine[]>>;
  insertMany(
    transaction: Transaction,
    runId: string,
    lines: readonly ResultLine<DeductionLine>[],
  ): Promise<void>;
  clearRun(transaction: Transaction, runId: string): Promise<void>;
  /** As `clearRun`, for a named set of employments only. Called before every batch's inserts. */
  clearEmployments(
    transaction: Transaction,
    runId: string,
    employmentIds: readonly string[],
  ): Promise<void>;
}

/** A line and the result it belongs to, so the batch insert needs no second lookup. */
export interface ResultLine<TLine> {
  readonly resultId: string;
  readonly line: TLine;
}

export interface ExceptionStore {
  forRun(transaction: Transaction, runId: string): Promise<readonly PayrollExceptionState[]>;
  insertMany(transaction: Transaction, exceptions: readonly PayrollExceptionState[]): Promise<void>;
  clearRun(transaction: Transaction, runId: string): Promise<void>;
  /** As `clearRun`, for a named set of employments only. Called before every batch's inserts. */
  clearEmployments(
    transaction: Transaction,
    runId: string,
    employmentIds: readonly string[],
  ): Promise<void>;
}

export interface AdjustmentStore {
  byId(transaction: Transaction, id: string): Promise<PayrollAdjustmentState | undefined>;
  forRun(transaction: Transaction, runId: string): Promise<readonly PayrollAdjustmentState[]>;
  insert(transaction: Transaction, state: PayrollAdjustmentState): Promise<void>;
}

export interface DecisionStore {
  forRun(transaction: Transaction, runId: string): Promise<readonly ApprovalDecisionState[]>;
  byId(transaction: Transaction, id: string): Promise<ApprovalDecisionState | undefined>;
  insert(transaction: Transaction, state: ApprovalDecisionState): Promise<void>;
}

export interface ReconciliationRecord {
  readonly payrollRunId: string;
  readonly employmentId: string;
  readonly staleSource: string;
  readonly previousDigest?: string;
  readonly currentDigest?: string;
  readonly detectedAt: Date;
}

export interface ReconciliationStore {
  forRun(transaction: Transaction, runId: string): Promise<readonly ReconciliationRecord[]>;
  insertMany(transaction: Transaction, records: readonly ReconciliationRecord[]): Promise<void>;
}

/**
 * Both outputs are written **already finalized**.
 *
 * They exist only because finalization created them, so there is no moment at which one is legally
 * mutable — and stamping `finalized_at` on insert rather than by a sweep afterwards saves updating
 * three hundred thousand rows that were written seconds earlier. The benchmark measured that sweep;
 * it was a third of finalization's cost at a hundred thousand employees.
 *
 * The trigger therefore protects these rows from the instant they exist, which is strictly stronger
 * than protecting them a statement later.
 */
export interface AccountingStore {
  forRun(transaction: Transaction, runId: string, paged: Paged): Promise<Page<AccountingLine>>;
  insertMany(
    transaction: Transaction,
    lines: readonly AccountingLine[],
    finalizedAt: Date,
  ): Promise<void>;
}

export interface PaymentStore {
  forRun(transaction: Transaction, runId: string, paged: Paged): Promise<Page<PaymentInstruction>>;
  insertMany(
    transaction: Transaction,
    instructions: readonly PaymentInstruction[],
    finalizedAt: Date,
  ): Promise<void>;
}

export interface DashboardCounts {
  readonly openPeriods: number;
  readonly runsAwaitingApproval: number;
  readonly staleRuns: number;
  readonly unresolvedExceptions: number;
  readonly finalizedThisMonth: number;
  readonly groupsConfigured: number;
}

export interface DashboardStore {
  counts(transaction: Transaction): Promise<DashboardCounts>;
}

export interface PayrollStores {
  readonly groups: GroupStore;
  readonly deductionDefinitions: DeductionDefinitionStore;
  readonly periods: PeriodStore;
  readonly runs: RunStore;
  readonly snapshots: SnapshotStore;
  readonly results: ResultStore;
  readonly earnings: EarningLineStore;
  readonly deductions: DeductionLineStore;
  readonly exceptions: ExceptionStore;
  readonly adjustments: AdjustmentStore;
  readonly decisions: DecisionStore;
  readonly reconciliations: ReconciliationStore;
  readonly accounting: AccountingStore;
  readonly payments: PaymentStore;
  readonly dashboard: DashboardStore;
  readonly statutoryProfiles: StatutoryProfileStore;
  readonly companyLogo: CompanyLogoStore;
  readonly loanRepayments: LoanRepaymentStore;
  readonly bankAccounts: BankAccountStore;
  /** The company provident fund's terms and members (ADR-0100). */
  readonly providentFunds: ProvidentFundStore;
  /** Review codes on a run's lines, listed for approval (independent audit 9 Dec, finding 11). */
  readonly reviews: ReviewStore;
  /** "Checked" ticks on a run's results (owner, 17 Dec 2026). */
  readonly resultChecks: ResultCheckStore;
}
