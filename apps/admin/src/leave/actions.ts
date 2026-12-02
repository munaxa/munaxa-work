'use server';

import type { LeaveRequestView } from '@work/leave/contracts';

import { apiOutcome } from '../shell/api-request';
import { apiSend } from '../shell/api-write';
import {
  backOf,
  bilingual,
  defined,
  flag,
  optionalNumber,
  optionalText,
  segment,
  text,
} from '../shell/form-data';
import { finish } from '../shell/form-result';
import { leaveCode } from './codes';
import { stepsFrom } from './step-values';
import { MINUTES_PER_DAY } from '../shell/format';

/**
 * What the Leave screens can change, as the signed-in person (C-2).
 *
 * Setting leave up (a type, a policy, publishing both, applying the policy to the company, giving
 * people their days) and working with requests (raising one on somebody's behalf, approving,
 * rejecting, withdrawing, cancelling). Each is Leave's own operation behind its own permission
 * (`leave.policy.manage`, `leave.policy.publish`, `leave.entitlement.manage`, `leave.request`,
 * `leave.approve`, `leave.cancel`); Leave counts the working days, checks the balance and decides.
 *
 * Every state change carries the version the person read, so two people deciding the same request
 * at once cannot both win: the second is told the request changed and to look again.
 */

/** A leave type, such as "Annual leave", counted in days. */
export const defineLeaveType = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/leave/types', {
    code: leaveCode(text(form, 'code')),
    name: bilingual(form, 'name'),
    unit: 'days',
    paidTreatmentCode: text(form, 'paidTreatmentCode') || 'paid',
    accrues: true,
    requiresAttachment: flag(form, 'requiresAttachment'),
  });
  return finish(outcome, backOf(form), 'admin.result.leaveTypeDefined');
};

/** Freezes a draft type or policy so it can be used. */
export const publishLeaveDefinition = async (form: FormData): Promise<void> => {
  const kind = text(form, 'kind') === 'policy' ? 'policies' : 'types';
  const outcome = await apiSend('POST', `/leave/${kind}/${segment(form, 'id')}/publication`, {
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return finish(outcome, backOf(form), 'admin.result.leavePublished');
};

/** A policy for a type: from when, and who approves a request, in order. */
export const defineLeavePolicy = async (form: FormData): Promise<void> => {
  const steps = stepsFrom(form);
  const outcome = await apiSend('POST', '/leave/policies', {
    leaveTypeId: text(form, 'leaveTypeId'),
    code: leaveCode(text(form, 'code')),
    name: bilingual(form, 'name'),
    effectiveFrom: text(form, 'effectiveFrom'),
    ...(steps.length > 0
      ? { approvalSteps: steps }
      : { approvalsRequired: optionalNumber(form, 'approvalsRequired') ?? 1 }),
  });
  return finish(outcome, backOf(form), 'admin.result.leavePolicyDefined');
};

/** Applies a published policy to the whole company from a date. */
export const assignPolicyToCompany = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/leave/policies/${segment(form, 'leavePolicyId')}/assignments`,
    { scope: 'tenant', effectiveFrom: text(form, 'effectiveFrom') },
  );
  return finish(outcome, backOf(form), 'admin.result.leavePolicyAssigned');
};

/** Gives a person days of a type for the leave year containing a date. Stored as minutes. */
export const grantEntitlement = async (form: FormData): Promise<void> => {
  const days = optionalNumber(form, 'days') ?? 0;
  const outcome = await apiSend('POST', '/leave/entitlements', {
    employmentId: text(form, 'employmentId'),
    leaveTypeId: text(form, 'leaveTypeId'),
    onDate: text(form, 'onDate'),
    grantedMinutes: Math.round(days * MINUTES_PER_DAY),
    source: text(form, 'source') || 'opening',
  });
  return finish(outcome, backOf(form), 'admin.result.entitlementGranted');
};

/**
 * Raises a request on somebody's behalf and submits it, in one step.
 *
 * Leave separates the two (a draft blocks nothing); an HR officer filing a request somebody asked
 * for wants it submitted. The request's version is read back between the two, never assumed.
 */
export const raiseLeaveRequest = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const raised = await apiSend<{ readonly leaveRequestId?: string }>(
    'POST',
    '/leave/requests',
    defined({
      employmentId: text(form, 'employmentId'),
      leaveTypeId: text(form, 'leaveTypeId'),
      fromDate: text(form, 'fromDate'),
      toDate: text(form, 'toDate'),
      justification: optionalText(form, 'justification'),
    }),
  );
  const id = raised.kind === 'ok' ? raised.value?.leaveRequestId : undefined;
  if (raised.kind !== 'ok' || id === undefined) {
    return finish(raised, back, 'admin.result.leaveRequested');
  }
  const path = `/leave/requests/${encodeURIComponent(id)}`;
  const record = `/leave/requests/${encodeURIComponent(id)}?lang=${optionalText(form, 'lang') ?? 'en'}`;
  const read = await apiOutcome<LeaveRequestView>(path);
  if (read.kind !== 'ok') return finish(raised, back, 'admin.result.leaveRequested', record);
  const submitted = await apiSend('POST', `${path}/submission`, {
    expectedVersion: read.value.version,
  });
  return finish(submitted, record, 'admin.result.leaveRequested', record);
};

/** Approves or rejects a request. The decider is the signed-in person; Leave refuses self-approval. */
export const decideLeaveRequest = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/leave/requests/${segment(form, 'leaveRequestId')}/decision`,
    defined({
      decision: text(form, 'decision') === 'rejected' ? 'rejected' : 'approved',
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
      comment: optionalText(form, 'comment'),
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.leaveDecided');
};

/** Withdraws an undecided request, or cancels an approved one. */
export const unmakeLeaveRequest = async (form: FormData): Promise<void> => {
  const cancel = text(form, 'mode') === 'cancel';
  const outcome = await apiSend(
    'POST',
    `/leave/requests/${segment(form, 'leaveRequestId')}/${cancel ? 'cancellation' : 'withdrawal'}`,
    { expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0 },
  );
  return finish(
    outcome,
    backOf(form),
    cancel ? 'admin.result.leaveCancelled' : 'admin.result.leaveWithdrawn',
  );
};

/**
 * Recalculates the balances whose ledger moved after they were last calculated (walkthrough 2 Dec:
 * every balance read 0 because nothing ever ran this). Leave's own command behind `leave.manage`,
 * idempotent and bounded by the module, so pressing it twice does no harm.
 */
export const recalculateLeaveBalances = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/leave/balances/recalculation', {});
  return finish(outcome, backOf(form), 'admin.result.leaveBalancesRecalculated');
};
