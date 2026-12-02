/**
 * Every permission this module registers.
 *
 * Declared here and referenced by handlers, never spelled out at a call site, because a permission
 * string that exists in two places will eventually differ in one — and the difference fails open
 * exactly once, on the endpoint whose spelling nobody checked.
 *
 * **Six separations are deliberate, and each protects a different thing.**
 *
 * *Requesting is not approving.* This is the separation of duties the whole approval model rests
 * on, and it holds even for somebody granted both: the domain refuses self-approval and a check
 * constraint refuses it in the database. A control that depends on nobody holding two roles is a
 * control that fails the first time somebody does.
 *
 * *Reading a balance is not reading the reasons behind it.* `leave.balance.read` sees numbers;
 * `leave.read` sees requests, and a leave request carries a justification that on a sick-leave
 * request is close to health data. A manager approving a rota needs the first and has no business
 * with the second (§30).
 *
 * *Drafting a policy is not publishing it.* A published policy version governs everybody it is
 * assigned to and cannot be edited afterwards; drafting next year's carry-over cap is ordinary work.
 *
 * *Adjusting a balance is its own permission.* It is the one movement in the ledger that no rule
 * produced and no request explains, which makes it the one an auditor looks at first.
 *
 * *Running accrual is not managing entitlement.* A run applies a policy to a page of employments; a
 * grant is a decision about one person.
 *
 * *Exporting is held by fewer people than reading.* An export is the highest-volume disclosure this
 * module can make, and leave data says who was away, when, and — through the type — sometimes why.
 */
export const LeavePermissions = {
  /** Leave requests, balances and calendars across the tenant. */
  read: 'leave.read',
  /** An employee's own leave. Resolved to the caller's own employment server-side, never from the wire. */
  readOwn: 'leave.read-own',
  /** Submitting on behalf of somebody else — an HR administrator acting for an employee. */
  request: 'leave.request',
  /** Submitting, and taking back, their own. Resolved to the caller's own employment server-side. */
  requestOwn: 'leave.request-own',
  /**
   * A line manager's view of their direct reports' leave, and of nobody else's.
   *
   * Separate from `read` because `read` is the whole register. "My team" is resolved on the server
   * from the caller's own primary employment and Employment's reporting line, never from anything
   * the caller sends, and the team view withholds the requester's justification (§30).
   */
  readTeam: 'leave.read-team',
  /** Deciding a direct report's request. Never anybody else's, and never one's own. */
  approveTeam: 'leave.approve-team',
  /**
   * The company doctor's step: seeing the requests waiting on it, with the employee's note, and
   * deciding that step only (owner decision, 2 Dec 2026). Health information, so held alone by the
   * company doctor and asking for a second factor.
   */
  approveMedical: 'leave.approve-medical',

  /** Amending, withdrawing or moving a request administratively. */
  manage: 'leave.manage',
  /** **Deciding.** Never the same permission as requesting. */
  approve: 'leave.approve',
  /** Unmaking an approved request, which reverses a ledger consumption. */
  cancel: 'leave.cancel',
  /** Writing an adjustment to the ledger. The movement no rule produced. */
  adjust: 'leave.adjust',

  entitlementManage: 'leave.entitlement.manage',
  /** Running accrual, closing a leave year, expiring carry-over. */
  accrualRun: 'leave.accrual.run',

  policyManage: 'leave.policy.manage',
  /** Freezing a type or a policy version. Separate, because a published policy governs everybody. */
  policyPublish: 'leave.policy.publish',

  /** Reading a balance without reading the reasons. Narrower than `leave.read`, deliberately. */
  balanceRead: 'leave.balance.read',
  /** Taking the leave register out of the product. Held by fewer people than read. */
  export: 'leave.export',
} as const;

export type LeavePermission = (typeof LeavePermissions)[keyof typeof LeavePermissions];

export const ALL_LEAVE_PERMISSIONS: readonly LeavePermission[] = Object.values(LeavePermissions);
