'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, many, optionalBilingual, optionalNumber, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';
import { documentRuleFrom, limitsFrom } from './revise-values';
import { stepsFrom } from './step-values';
import { documentLimitMinutes, unitOf } from './type-values';
import { bandsOf, carryOf } from './yearly-values';

/**
 * "Change" on a leave type in Settings › Leave (owner, 20 Dec 2026: one page, one panel per type
 * with name, days a year, rules and who approves). One Save sends each part the panel showed, in
 * turn, to the same Leave routes the separate forms used, so Leave still decides who may change
 * what (`leave.policy.manage` for the type, days and rules; `leave.policy.publish` for the
 * approvers). Each write to the rule moves its version on by one, so the next part sends the new
 * one. The first refusal stops the save and is what the person is shown; what was saved before
 * it stays. Changes count for requests made from now on.
 */

type Part = 'type' | 'days' | 'rules' | 'steps';

const versionAfter = (outcome: WriteOutcome, before: number): number => {
  if (outcome.kind !== 'ok') return before;
  const value = outcome.value as { readonly version?: unknown } | undefined;
  return typeof value?.version === 'number' ? value.version : before + 1;
};

const typePart = (form: FormData): Promise<WriteOutcome> => {
  const name = optionalBilingual(form, 'name');
  return apiSend('PATCH', `/leave/types/${segment(form, 'leaveTypeId')}`, {
    ...(name === undefined ? {} : { name }),
    requiresAttachment: documentRuleFrom(form) !== 'none',
    expectedVersion: optionalNumber(form, 'typeVersion') ?? 0,
  });
};

const rulePart = (form: FormData, part: Part, version: number): Promise<WriteOutcome> => {
  const rule = `/leave/policies/${segment(form, 'leavePolicyId')}`;
  switch (part) {
    case 'days':
      return apiSend('PATCH', `${rule}/yearly-days`, {
        expectedVersion: version,
        bands: bandsOf(form),
        ...carryOf(form),
      });
    case 'rules':
      return apiSend('PATCH', `${rule}/limits`, {
        ...limitsFrom(form, unitOf(text(form, 'unit'))),
        attachmentRequiredBeyondMinutes: documentLimitMinutes(documentRuleFrom(form)) ?? null,
        expectedVersion: version,
      });
    default:
      return apiSend('POST', `${rule}/approval-steps`, {
        approvalSteps: stepsFrom(form),
        expectedVersion: version,
      });
  }
};

const RULE_PARTS: readonly Part[] = ['days', 'rules', 'steps'];

export const saveLeaveTypeSettings = async (form: FormData): Promise<void> => {
  const parts = new Set(many(form, 'part'));
  let outcome: WriteOutcome = { kind: 'ok', value: undefined };
  if (parts.has('type')) outcome = await typePart(form);
  let version = optionalNumber(form, 'ruleVersion') ?? 0;
  for (const part of RULE_PARTS) {
    if (outcome.kind !== 'ok') break;
    if (!parts.has(part) || text(form, 'leavePolicyId') === '') continue;
    outcome = await rulePart(form, part, version);
    version = versionAfter(outcome, version);
  }
  return finish(outcome, backOf(form), 'admin.result.leaveTypeChanged');
};
