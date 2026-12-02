'use server';

import { randomUUID } from 'node:crypto';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, bilingual, text } from '../shell/form-data';
import { finish } from '../shell/form-result';
import { leaveCode } from './codes';
import { stepsFrom } from './step-values';
import { DOCUMENT_RULES, documentLimitMinutes, unitOf } from './type-values';

/**
 * A new leave type in one step (owner ask, 2 Dec 2026: "HR can create leave types, like sick,
 * annual, hourly, maternity, and assign a workflow to each").
 *
 * Before this, a type took three forms: the type, its rule, then "Apply to the whole company".
 * Now HR names it and chooses days or hours, whether a document is needed and who approves, in
 * order; this makes the type, its rule, publishes both and applies the rule to the whole company
 * from today, each as the signed-in person, so Leave still decides every step. If a step is
 * refused the ones before stay, and the setup page shows what is left to do.
 */

const today = (): string => new Date().toISOString().slice(0, 10);

type Step = () => Promise<WriteOutcome>;

const idOf = (outcome: WriteOutcome, key: string): string | undefined => {
  if (outcome.kind !== 'ok') return undefined;
  const value = (outcome.value as Record<string, unknown> | undefined)?.[key];
  return typeof value === 'string' ? value : undefined;
};

const codeFor = (form: FormData): string => {
  const typed = leaveCode(text(form, 'code'));
  const fromName = leaveCode(text(form, 'name.en'));
  const code = typed || fromName;
  return code.length >= 2 ? code.slice(0, 40) : `type-${randomUUID().slice(0, 8)}`;
};

/** Runs the steps in order and stops at the first refusal, which is what the person is shown. */
const inOrder = async (steps: readonly Step[]): Promise<WriteOutcome> => {
  let last: WriteOutcome = { kind: 'ok', value: undefined };
  for (const step of steps) {
    last = await step();
    if (last.kind !== 'ok') return last;
  }
  return last;
};

const publish = (kind: 'types' | 'policies', id: string): Promise<WriteOutcome> =>
  apiSend('POST', `/leave/${kind}/${id}/publication`, { expectedVersion: 1 });

const ruleOf = (form: FormData, leaveTypeId: string, code: string): Record<string, unknown> => {
  const unit = unitOf(text(form, 'unit'));
  const documentAfter = documentLimitMinutes(text(form, 'document'));
  return {
    leaveTypeId,
    code: `${code}-rule`.slice(0, 64),
    name: bilingual(form, 'name'),
    effectiveFrom: today(),
    approvalSteps: stepsFrom(form),
    limits: {
      halfDayPermitted: unit === 'days',
      hourlyPermitted: unit === 'hours',
      ...(documentAfter === undefined ? {} : { attachmentRequiredBeyondMinutes: documentAfter }),
    },
  };
};

export const createLeaveType = async (form: FormData): Promise<void> => {
  const code = codeFor(form);
  const unit = unitOf(text(form, 'unit'));
  let leaveTypeId: string | undefined;
  let leavePolicyId: string | undefined;

  const outcome = await inOrder([
    async () => {
      const made = await apiSend('POST', '/leave/types', {
        code,
        name: bilingual(form, 'name'),
        unit,
        paidTreatmentCode: text(form, 'paidTreatmentCode') || 'paid',
        accrues: unit === 'days',
        requiresAttachment: text(form, 'document') !== DOCUMENT_RULES[0],
      });
      leaveTypeId = idOf(made, 'leaveTypeId');
      return made;
    },
    () => publish('types', leaveTypeId ?? ''),
    async () => {
      const made = await apiSend('POST', '/leave/policies', ruleOf(form, leaveTypeId ?? '', code));
      leavePolicyId = idOf(made, 'leavePolicyId');
      return made;
    },
    () => publish('policies', leavePolicyId ?? ''),
    () =>
      apiSend('POST', `/leave/policies/${leavePolicyId ?? ''}/assignments`, {
        scope: 'tenant',
        effectiveFrom: today(),
      }),
  ]);

  return finish(outcome, backOf(form), 'admin.result.leaveTypeCreated');
};
