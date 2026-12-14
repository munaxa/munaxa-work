import {
  closeLeaveAdvanceHandler,
  listLeaveAdvancesHandler,
  openLeaveAdvanceHandler,
} from './advance.use-case.js';
import { listStepTimeLimitsHandler, setStepTimeLimitHandler } from './step-time-limits.js';
import {
  clearLeavePersonalDaysHandler,
  listLeavePersonalDaysHandler,
  setLeavePersonalDaysHandler,
  setLeaveYearlyDaysHandler,
} from './yearly-days.use-case.js';
import {
  addUsualClaimTypesHandler,
  changeClaimTypeHandler,
  claimTypeReadHandlers,
  defineClaimTypeHandler,
} from './claim-types.use-case.js';
import {
  decideClaimHandler,
  decideTeamClaimHandler,
  raiseOwnClaimHandler,
  withdrawOwnClaimHandler,
} from './claim.use-case.js';
import { claimReadHandlers } from './claim-queries.js';
import type { Command, CommandHandler, Query, QueryHandler, WorkModule } from '@work/kernel';

import { ALL_LEAVE_PERMISSIONS, LeavePermissions } from './leave-permissions.js';
import { amendLeaveRequestHandler } from './amendment.use-case.js';
import { attachmentListHandlers } from './attachment-list.js';
import {
  attachmentReadHandlers,
  uploadLeaveAttachmentHandler,
  uploadOwnLeaveAttachmentHandler,
} from './attachment.use-case.js';
import {
  decideMedicalLeaveRequestHandler,
  readHrQueueHandler,
  readMedicalQueueHandler,
  setApprovalStepsHandler,
} from './approval-steps.use-case.js';
import { cancelLeaveRequestHandler, withdrawLeaveRequestHandler } from './cancellation.use-case.js';
import { decideLeaveRequestHandler } from './decision.use-case.js';
import { adjustBalanceHandler, grantEntitlementHandler } from './entitlement.use-case.js';
import { expireCarryOverHandler } from './expiry.use-case.js';
import { closeLeaveYearHandler } from './leave-year.use-case.js';
import { reviseLeavePolicyLimitsHandler } from './policy-limits.use-case.js';
import {
  assignLeavePolicyHandler,
  declareBlackoutHandler,
  defineLeavePolicyHandler,
  publishLeavePolicyHandler,
} from './policy.use-case.js';
import { recalculateBalancesHandler } from './recalculate.use-case.js';
import { raiseLeaveRequestHandler, submitLeaveRequestHandler } from './request.use-case.js';
import { runAccrualHandler } from './accrual.use-case.js';
import {
  defineLeaveTypeHandler,
  publishLeaveTypeHandler,
  reviseLeaveTypeHandler,
  retireLeaveTypeHandler,
} from './type.use-case.js';
import {
  readBalanceAsOfHandler,
  readBalancesHandler,
  readLedgerHandler,
  readProjectedBalanceHandler,
} from './balance-queries.js';
import {
  listAccrualRunsHandler,
  listAdjustmentsHandler,
  listEntitlementsHandler,
  listPoliciesHandler,
  listTypesHandler,
  readDashboardHandler,
} from './definition-queries.js';
import { readSetupPoliciesHandler, readSetupTypesHandler } from './setup-queries.js';
import { approvedLeaveAffectingHandler, approvedLeaveForHandler } from './directory-queries.js';
import { remoteWorkOnHandler } from './remote-work-query.js';
import { balancesAwaitingRecalculationHandler } from './reconciliation-query.js';
import { readLeavePayrollPeriodHandler } from './payroll-period-query.js';
import {
  readApprovalChainHandler,
  readCalendarHandler,
  readRequestHandler,
  searchRequestsHandler,
} from './request-queries.js';
import {
  readMyBalancesHandler,
  readMyRequestHandler,
  readMyRequestsHandler,
  readRequestableTypesHandler,
  readTeamRequestHandler,
  readTeamRequestsHandler,
  readTeamTypesHandler,
} from './self-service-queries.js';
import { readMyProfileHandler, readTeamMembersHandler } from './self-service-people.js';
import {
  cancelOwnLeaveRequestHandler,
  decideTeamLeaveRequestHandler,
  raiseOwnLeaveRequestHandler,
  submitOwnLeaveRequestHandler,
  withdrawOwnLeaveRequestHandler,
} from './self-service-commands.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * The module's declaration: what Leave offers, in one place, so the registry can derive everything
 * else — permissions, navigation, health.
 *
 * There is no `sender` parameter here, and its absence is worth noting. Attendance needed one
 * because its import command sends the same command a turnstile does, which is a genuine cycle in
 * its own handler list. Leave has no such cycle: nothing in this module sends a Leave command, and
 * the two cross-module reads are **ports**, resolved by the composition root against Employment's
 * and Attendance's published services under bounded service grants.
 */
export const leaveModule = (dependencies: LeaveDependencies): WorkModule => ({
  name: 'leave',

  commands: commandsOf(dependencies),

  queries: queriesOf(dependencies),

  navigation: [
    {
      key: 'leave.requests',
      path: '/leave',
      permission: LeavePermissions.read,
      order: 45,
    },
  ],

  // The read permissions no handler declares alone are stated here too, so the administration
  // screen offers the whole set rather than the subset that happens to be a handler's own.
  permissions: ALL_LEAVE_PERMISSIONS,
});

const commandsOf = (dependencies: LeaveDependencies): readonly CommandHandler<Command, unknown>[] =>
  [
    defineLeaveTypeHandler(dependencies),
    publishLeaveTypeHandler(dependencies),
    reviseLeaveTypeHandler(dependencies),
    retireLeaveTypeHandler(dependencies),
    reviseLeavePolicyLimitsHandler(dependencies),

    defineLeavePolicyHandler(dependencies),
    publishLeavePolicyHandler(dependencies),
    assignLeavePolicyHandler(dependencies),
    declareBlackoutHandler(dependencies),

    grantEntitlementHandler(dependencies),
    adjustBalanceHandler(dependencies),

    raiseLeaveRequestHandler(dependencies),
    submitLeaveRequestHandler(dependencies),
    decideLeaveRequestHandler(dependencies),
    withdrawLeaveRequestHandler(dependencies),
    cancelLeaveRequestHandler(dependencies),
    amendLeaveRequestHandler(dependencies),

    runAccrualHandler(dependencies),
    closeLeaveYearHandler(dependencies),
    expireCarryOverHandler(dependencies),

    recalculateBalancesHandler(dependencies),

    // Self-service: the same commands with "whose" resolved on the server, never taken from a body.
    raiseOwnLeaveRequestHandler(dependencies),
    submitOwnLeaveRequestHandler(dependencies),
    withdrawOwnLeaveRequestHandler(dependencies),
    cancelOwnLeaveRequestHandler(dependencies),
    decideTeamLeaveRequestHandler(dependencies),

    // Ordered approval steps: a rule's steps, and the company doctor's door.
    setApprovalStepsHandler(dependencies),
    decideMedicalLeaveRequestHandler(dependencies),

    // Documents attached to a request (ADR-0086).
    uploadOwnLeaveAttachmentHandler(dependencies),
    uploadLeaveAttachmentHandler(dependencies),

    // Overtime claims and reimbursement requests (ADR-0087).
    defineClaimTypeHandler(dependencies),
    changeClaimTypeHandler(dependencies),
    addUsualClaimTypesHandler(dependencies),
    raiseOwnClaimHandler(dependencies),
    withdrawOwnClaimHandler(dependencies),
    decideTeamClaimHandler(dependencies),
    decideClaimHandler(dependencies),

    // Leave taken ahead: HR opening part of next year's leave for one person (7 Dec 2026).
    openLeaveAdvanceHandler(dependencies),
    closeLeaveAdvanceHandler(dependencies),
    setLeaveYearlyDaysHandler(dependencies),
    setLeavePersonalDaysHandler(dependencies),
    setStepTimeLimitHandler(dependencies),
    clearLeavePersonalDaysHandler(dependencies),
  ] as readonly CommandHandler<Command, unknown>[];

const queriesOf = (dependencies: LeaveDependencies): readonly QueryHandler<Query, unknown>[] =>
  [
    listTypesHandler(dependencies),
    listPoliciesHandler(dependencies),
    readSetupTypesHandler(dependencies),
    readSetupPoliciesHandler(dependencies),
    listEntitlementsHandler(dependencies),
    listAdjustmentsHandler(dependencies),
    listAccrualRunsHandler(dependencies),
    readDashboardHandler(dependencies),

    readBalancesHandler(dependencies),
    readBalanceAsOfHandler(dependencies),
    readProjectedBalanceHandler(dependencies),
    readLedgerHandler(dependencies),
    balancesAwaitingRecalculationHandler(dependencies),

    searchRequestsHandler(dependencies),
    readRequestHandler(dependencies),
    readApprovalChainHandler(dependencies),
    readCalendarHandler(dependencies),

    // The two Attendance calls and the one Payroll call. The whole of Leave's published
    // cross-module surface, and it points one way: nothing here writes to another module.
    approvedLeaveForHandler(dependencies),
    approvedLeaveAffectingHandler(dependencies),
    remoteWorkOnHandler(dependencies),
    readLeavePayrollPeriodHandler(dependencies),

    readMyRequestsHandler(dependencies),
    readMyRequestHandler(dependencies),
    readMyBalancesHandler(dependencies),
    readRequestableTypesHandler(dependencies),
    readTeamRequestsHandler(dependencies),
    readTeamRequestHandler(dependencies),
    readMyProfileHandler(dependencies),
    readTeamMembersHandler(dependencies),
    readTeamTypesHandler(dependencies),
    readMedicalQueueHandler(dependencies),
    readHrQueueHandler(dependencies),
    ...attachmentReadHandlers(dependencies),
    ...attachmentListHandlers(dependencies),
    ...claimTypeReadHandlers(dependencies),
    ...claimReadHandlers(dependencies),
    listLeaveAdvancesHandler(dependencies),
    listLeavePersonalDaysHandler(dependencies),
    listStepTimeLimitsHandler(dependencies),
  ] as readonly QueryHandler<Query, unknown>[];
