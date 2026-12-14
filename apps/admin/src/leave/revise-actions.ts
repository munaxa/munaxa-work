'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, many, optionalBilingual, optionalNumber, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';
import { documentRuleFrom, limitsFrom } from './revise-values';
import { documentLimitMinutes, unitOf } from './type-values';

/**
 * Changing a leave type or its rule after it is in use (owner ask, 6 Dec 2026; owner decision the
 * same day: only the organisation admin and the HR manager). Leave decides who may, through
 * `leave.policy.manage`, and keeps what a type *is* fixed: its unit, code and pay. What changes
 * applies to requests made from now on; requests already made keep the decision they got.
 */

const MAX_RULES = 20;

/** Each rule of the type, as `<id>:<version>`, gets the new document limit. */
const ruleDocuments = async (
  form: FormData,
  minutes: number | undefined,
): Promise<WriteOutcome> => {
  let last: WriteOutcome = { kind: 'ok', value: undefined };
  for (const entry of many(form, 'rule').slice(0, MAX_RULES)) {
    const [id = '', version = '0'] = entry.split(':');
    last = await apiSend('PATCH', `/leave/policies/${encodeURIComponent(id)}/limits`, {
      attachmentRequiredBeyondMinutes: minutes ?? null,
      expectedVersion: Number(version) || 0,
    });
    if (last.kind !== 'ok') return last;
  }
  return last;
};

export const reviseLeaveType = async (form: FormData): Promise<void> => {
  const rule = documentRuleFrom(form);
  const name = optionalBilingual(form, 'name');
  const outcome = await apiSend('PATCH', `/leave/types/${segment(form, 'leaveTypeId')}`, {
    ...(name === undefined ? {} : { name }),
    requiresAttachment: rule !== 'none',
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  const after =
    outcome.kind === 'ok' ? await ruleDocuments(form, documentLimitMinutes(rule)) : outcome;
  return finish(after, backOf(form), 'admin.result.leaveTypeChanged');
};

export const reviseLeaveLimits = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'PATCH',
    `/leave/policies/${segment(form, 'leavePolicyId')}/limits`,
    {
      ...limitsFrom(form, unitOf(text(form, 'unit'))),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    },
  );
  return finish(outcome, backOf(form), 'admin.result.leaveLimitsChanged');
};

/**
 * "Delete" on a leave type (owner, 14 Dec 2026). Leave retires it: requests and balances already
 * made with it stay, and nobody can ask for it again.
 */
export const deleteLeaveType = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', `/leave/types/${segment(form, 'leaveTypeId')}/retirement`, {
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return finish(outcome, backOf(form), 'admin.result.leaveTypeDeleted');
};
