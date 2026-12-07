import { uuidV7, type RuleDefinition } from '@work/kernel';

import {
  LeaveAggregate,
  bilingualFrom,
  checkedCivilDate,
  checkedCode,
  checkedMetadata,
  checkedOptionalCivilDate,
  checkedOptionalCode,
  type BilingualInput,
  type BilingualText,
  type Metadata,
} from './leave-aggregate.js';
import { accept, refuse, type LeaveResult } from './leave-rejection.js';
import {
  checkedAccrual,
  checkedCarryOver,
  checkedLeaveYear,
  checkedLimits,
  type AccrualSettings,
  type CarryOverSettings,
  type LeaveYearSettings,
  type LimitSettings,
  type ServiceBand,
} from './leave-policy-settings.js';
import { revisedLimits, type LimitRevision } from './leave-policy-limits.js';
import { isApprovalStep, type ApprovalStep, type DefinitionStatus } from './leave-vocabulary.js';

/**
 * The rules that govern a leave type for some part of the workforce, versioned and effective-dated.
 *
 * **Not one threshold in here ships with a value.** Every limit is nullable and inert, every accrual
 * figure defaults to zero and every carry-over method defaults to `none`. Twenty-one days after five
 * years is Jordanian law; ninety days of maternity is Saudi law; neither is this product's opinion,
 * and a "sensible default" is how a statutory rule creeps into a core module and becomes wrong in
 * the second country (§22).
 *
 * **A published version is immutable.** Changing a policy drafts the next version, and both the
 * request and the ledger entry record which version governed them — so a policy widened in June
 * does not retroactively re-entitle March. This is the rule Phase 7 established for plan versions
 * (ADR-0048) and Phase 8 for shifts and schedules, and it exists because somebody eventually
 * disputes a figure and the only defensible answer is the rules that were actually in force.
 *
 * **`leaveYearCalendar` is a first-class column** rather than a display preference, because it
 * changes *when entitlement resets*. A tenant with a Hijri statutory type and a Gregorian
 * discretionary one needs both, which is why the leave year lives on the policy version and not on
 * the tenant (§35.6).
 *
 * **`eligibilityRule` is a `RuleDefinition`**, evaluated by the kernel engine and versioned by
 * `versionInForce`. It is how a country pack supplies "eligible after ninety days of continuous
 * service in a permanent contract" as *data*, with a trace that explains a refusal — rather than as
 * a branch in this file that would have to be extended for the next jurisdiction.
 */

export interface LeavePolicyState
  extends LimitSettings, AccrualSettings, CarryOverSettings, LeaveYearSettings {
  readonly id: string;
  readonly tenantId: string;
  readonly leaveTypeId: string;
  readonly code: string;
  readonly name: BilingualText;
  readonly versionNumber: number;
  readonly status: DefinitionStatus;
  readonly effectiveFrom: string;
  readonly effectiveTo?: string;
  readonly eligibilityRule?: RuleDefinition<boolean>;
  /** Yearly days by years of service, set by HR (`yearly-days.ts`). */
  readonly serviceBands?: readonly ServiceBand[];
  readonly approvalRequired: boolean;
  /** How many distinct humans must decide. Sequence, not routing — routing is Workflow's (§12.2). */
  readonly approvalsRequired: number;
  /**
   * Who decides, in order. When present its length *is* `approvalsRequired`; empty means the older
   * count of distinct approvers with no step owners.
   */
  readonly approvalSteps: readonly ApprovalStep[];
  readonly selfApprovalPermitted: boolean;
  /** Eligibility only. What encashed leave is *worth* is Payroll's, and no column here holds it. */
  readonly encashable: boolean;
  readonly encashmentCapMinutes?: number;
  readonly countryPackId?: string;
  readonly countryPackVersion?: string;
  readonly publishedAt?: Date;
  readonly publishedBy?: string;
  readonly metadata: Metadata;
  readonly version: number;
}

export interface DefineLeavePolicy {
  readonly tenantId: string;
  readonly leaveTypeId: string;
  readonly code: string;
  readonly name: BilingualInput;
  readonly versionNumber?: number;
  readonly effectiveFrom: string;
  readonly effectiveTo?: string;
  readonly eligibilityRule?: RuleDefinition<boolean>;
  readonly limits?: Partial<LimitSettings>;
  readonly accrual?: Partial<AccrualSettings>;
  readonly carryOver?: Partial<CarryOverSettings>;
  readonly leaveYear?: Partial<LeaveYearSettings>;
  readonly approvalsRequired?: number;
  readonly approvalSteps?: readonly string[];
  readonly selfApprovalPermitted?: boolean;
  readonly encashable?: boolean;
  readonly encashmentCapMinutes?: number;
  readonly countryPackId?: string;
  readonly countryPackVersion?: string;
  readonly metadata?: Metadata;
}

const MAX_APPROVALS = 10;

export {
  REVISABLE_LIMITS,
  type LimitRevision,
  type RevisableLimit,
} from './leave-policy-limits.js';

/**
 * An ordered list of step owners: known steps only, each at most once. A step that appeared twice
 * would ask the same door twice, and the second decision would be refused as already made.
 */
export const checkedApprovalSteps = (
  steps: readonly string[] | undefined,
): LeaveResult<readonly ApprovalStep[]> => {
  if (steps === undefined) return accept([]);
  if (steps.length > MAX_APPROVALS) return refuse('approvals_required_out_of_range');
  const known: ApprovalStep[] = [];
  for (const step of steps) {
    if (!isApprovalStep(step)) return refuse('approval_step_unknown', { step: String(step) });
    if (known.includes(step)) return refuse('approval_step_repeated', { step });
    known.push(step);
  }
  return accept(known);
};

export class LeavePolicy extends LeaveAggregate {
  private constructor(private state: LeavePolicyState) {
    super(state.id, state.tenantId, state.version, 'LeavePolicy');
  }

  public static define(request: DefineLeavePolicy, occurredAt: Date): LeaveResult<LeavePolicy> {
    const identity = checkedIdentity(request);

    if (!identity.ok) return identity;

    const settings = checkedSettings(request);

    if (!settings.ok) return settings;

    const approval = checkedApproval(request);

    if (!approval.ok) return approval;

    const metadata = checkedMetadata(request.metadata);

    if (!metadata.ok) return metadata;

    return accept(
      new LeavePolicy({
        id: uuidV7(occurredAt.getTime()),
        tenantId: request.tenantId,
        leaveTypeId: request.leaveTypeId,
        ...identity.value,
        ...settings.value,
        ...approval.value,
        ...(request.eligibilityRule === undefined
          ? {}
          : { eligibilityRule: request.eligibilityRule }),
        status: 'draft',
        versionNumber: request.versionNumber ?? 1,
        metadata: metadata.value,
        version: 0,
      }),
    );
  }

  public static rehydrate(state: LeavePolicyState): LeavePolicy {
    return new LeavePolicy(state);
  }

  public get status(): DefinitionStatus {
    return this.state.status;
  }

  public get leaveTypeId(): string {
    return this.state.leaveTypeId;
  }

  /**
   * Freezes the version.
   *
   * Behind a permission of its own (`leave.policy.publish`), separate from drafting, because a
   * published policy governs everybody it is assigned to — and the person who drafts next year's
   * carry-over cap should not be the person who makes it binding without anyone else looking.
   */
  public publish(by: string, at: Date): LeaveResult<LeavePolicyState> {
    if (this.state.status !== 'draft') return refuse('leave_policy_not_draft');

    this.state = { ...this.state, status: 'published', publishedAt: at, publishedBy: by };
    return accept(this.state);
  }

  /**
   * Who approves, in order, for requests raised from now on.
   *
   * The one thing that may change on a published version, and only because it governs nobody's
   * past: every request keeps the steps it was raised with, so no balance, entitlement or decision
   * already made is touched. Requests already waiting keep their old route. A superseded version
   * governs no new request, so changing it would mean nothing.
   */
  public routeThrough(steps: readonly string[]): LeaveResult<LeavePolicyState> {
    if (this.state.status === 'superseded') return refuse('leave_policy_not_published');

    const checked = checkedApprovalSteps(steps);

    if (!checked.ok) return checked;
    if (checked.value.length === 0) return refuse('approval_steps_required');

    this.state = {
      ...this.state,
      approvalSteps: checked.value,
      approvalsRequired: checked.value.length,
      approvalRequired: true,
    };
    return accept(this.state);
  }

  /**
   * The limits a new request is checked against (owner ask 6 Dec 2026: "policies should be editable
   * by admin or HR manager").
   *
   * Like `routeThrough`, this governs nobody's past: these limits are checked when a request is made,
   * so an approved request keeps its decision and no balance or ledger entry moves. A request still
   * waiting is checked again against the current limits when it is decided (security review L-3).
   * Accrual, carry-over and the leave year are not here, because they decide what a balance *is*;
   * changing those still drafts the next version. `null` removes a cap.
   */
  public reviseLimits(change: LimitRevision): LeaveResult<LeavePolicyState> {
    if (this.state.status === 'superseded') return refuse('leave_policy_not_published');

    const next = revisedLimits(this.state, change);
    if (!next.ok) return next;
    this.state = next.value;
    return accept(this.state);
  }

  public supersede(): LeaveResult<LeavePolicyState> {
    if (this.state.status !== 'published') return refuse('leave_policy_not_published');

    this.state = { ...this.state, status: 'superseded' };
    return accept(this.state);
  }

  public snapshot(): LeavePolicyState {
    return this.state;
  }
}

const checkedIdentity = (
  request: DefineLeavePolicy,
): LeaveResult<{
  readonly code: string;
  readonly name: BilingualText;
  readonly effectiveFrom: string;
  readonly effectiveTo?: string;
  readonly countryPackId?: string;
  readonly countryPackVersion?: string;
}> => {
  const code = checkedCode(request.code, 'code');

  if (!code.ok) return code;

  const name = bilingualFrom(request.name, 'name');

  if (!name.ok) return name;

  const period = checkedPeriod(request);

  if (!period.ok) return period;

  const pack = checkedOptionalCode(request.countryPackId, 'countryPackId');

  if (!pack.ok) return pack;

  return accept({
    code: code.value,
    name: name.value,
    ...period.value,
    ...(pack.value === undefined ? {} : { countryPackId: pack.value }),
    ...(request.countryPackVersion === undefined
      ? {}
      : { countryPackVersion: request.countryPackVersion }),
  });
};

const checkedPeriod = (
  request: DefineLeavePolicy,
): LeaveResult<{ readonly effectiveFrom: string; readonly effectiveTo?: string }> => {
  const from = checkedCivilDate(request.effectiveFrom, 'effectiveFrom');

  if (!from.ok) return from;

  const to = checkedOptionalCivilDate(request.effectiveTo, 'effectiveTo');

  if (!to.ok) return to;
  if (to.value !== undefined && to.value < from.value) {
    return refuse('period_ends_before_it_begins');
  }

  return accept({
    effectiveFrom: from.value,
    ...(to.value === undefined ? {} : { effectiveTo: to.value }),
  });
};

const checkedSettings = (
  request: DefineLeavePolicy,
): LeaveResult<LimitSettings & AccrualSettings & CarryOverSettings & LeaveYearSettings> => {
  const limits = checkedLimits(request.limits ?? {});

  if (!limits.ok) return limits;

  const accrual = checkedAccrual(request.accrual ?? {});

  if (!accrual.ok) return accrual;

  const carryOver = checkedCarryOver(request.carryOver ?? {});

  if (!carryOver.ok) return carryOver;

  const leaveYear = checkedLeaveYear(request.leaveYear ?? {});

  if (!leaveYear.ok) return leaveYear;

  return accept({ ...limits.value, ...accrual.value, ...carryOver.value, ...leaveYear.value });
};

/**
 * The owner's default route (2 Dec 2026): a rule that names neither its steps nor a count is
 * decided by the direct manager, then the HR officer. Only a rule that asks for a count, or for no
 * approval, keeps the older count-only behaviour (security review M-2).
 */
export const DEFAULT_APPROVAL_STEPS: readonly ApprovalStep[] = ['line_manager', 'hr'];

const defaultedSteps = (request: DefineLeavePolicy): readonly string[] | undefined =>
  request.approvalSteps === undefined && request.approvalsRequired === undefined
    ? DEFAULT_APPROVAL_STEPS
    : request.approvalSteps;

/**
 * How many decisions the policy requires, and whether the requester may make one.
 *
 * `approvalRequired` is derived from the count rather than supplied beside it, because two fields
 * saying the same thing eventually disagree — and the database says the same with a check
 * constraint. `selfApprovalPermitted` defaults to **false**, and the domain refuses self-approval
 * regardless of grants where it is false; a check constraint refuses it in the database too, so a
 * path around this code cannot quietly reintroduce it (§12.3).
 */
const checkedApproval = (
  request: DefineLeavePolicy,
): LeaveResult<{
  readonly approvalRequired: boolean;
  readonly approvalsRequired: number;
  readonly approvalSteps: readonly ApprovalStep[];
  readonly selfApprovalPermitted: boolean;
  readonly encashable: boolean;
  readonly encashmentCapMinutes?: number;
}> => {
  const steps = checkedApprovalSteps(defaultedSteps(request));

  if (!steps.ok) return steps;

  const approvals = steps.value.length > 0 ? steps.value.length : (request.approvalsRequired ?? 1);

  if (!isWholeWithin(approvals, MAX_APPROVALS)) return refuse('approvals_required_out_of_range');

  const cap = request.encashmentCapMinutes;

  if (cap !== undefined && !isWholeWithin(cap, Number.MAX_SAFE_INTEGER)) {
    return refuse('minutes_out_of_range', { field: 'encashmentCapMinutes' });
  }

  return accept({
    approvalRequired: approvals > 0,
    approvalsRequired: approvals,
    approvalSteps: steps.value,
    selfApprovalPermitted: request.selfApprovalPermitted ?? false,
    encashable: request.encashable ?? false,
    ...(cap === undefined ? {} : { encashmentCapMinutes: cap }),
  });
};

const isWholeWithin = (value: number, max: number): boolean =>
  Number.isInteger(value) && value >= 0 && value <= max;
