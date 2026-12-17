'use server';

import { randomUUID } from 'node:crypto';

import type { LeaveTypeView } from '@work/leave/contracts';

import { apiRead } from '../shell/api-request';
import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, bilingual, text } from '../shell/form-data';
import { finish } from '../shell/form-result';
import { leaveCode } from './codes';
import { ruleStartFor } from './rule-start';
import { stepsFrom } from './step-values';
import { DOCUMENT_RULES, documentLimitMinutes, unitOf } from './type-values';
import { missingUsualTypes } from './usual-leave-types';

/**
 * A new leave type in one step (owner ask, 2 Dec 2026: "HR can create leave types, like sick,
 * annual, hourly, maternity, and assign a workflow to each").
 *
 * Before this, a type took three forms: the type, its rule, then "Apply to the whole company".
 * Now HR names it and chooses days or hours, whether a document is needed and who approves, in
 * order; this makes the type, its rule, publishes both and applies the rule to the whole company
 * from 1 January this year (rule-start.ts), each as the signed-in person, so Leave still decides every step. If a step is
 * refused the ones before stay, and the setup page shows what is left to do.
 */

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

interface TypeSpec {
  readonly code: string;
  readonly name: unknown;
  readonly unit: 'days' | 'hours';
  readonly paidTreatmentCode: string;
  readonly requiresAttachment: boolean;
  readonly steps: readonly string[];
  readonly documentBeyondMinutes?: number;
  readonly limits?: Readonly<Record<string, number>>;
}

const ruleOf = (spec: TypeSpec, leaveTypeId: string): Record<string, unknown> => ({
  leaveTypeId,
  code: `${spec.code}-rule`.slice(0, 64),
  name: spec.name,
  effectiveFrom: ruleStartFor(),
  approvalSteps: spec.steps,
  limits: {
    halfDayPermitted: spec.unit === 'days',
    hourlyPermitted: spec.unit === 'hours',
    ...(spec.limits ?? {}),
    ...(spec.documentBeyondMinutes === undefined
      ? {}
      : { attachmentRequiredBeyondMinutes: spec.documentBeyondMinutes }),
  },
});

/** The type, its rule, both published, and the rule applied to the whole company this year. */
const makeType = async (spec: TypeSpec): Promise<WriteOutcome> => {
  let leaveTypeId: string | undefined;
  let leavePolicyId: string | undefined;

  return inOrder([
    async () => {
      const made = await apiSend('POST', '/leave/types', {
        code: spec.code,
        name: spec.name,
        unit: spec.unit,
        paidTreatmentCode: spec.paidTreatmentCode,
        accrues: spec.unit === 'days',
        requiresAttachment: spec.requiresAttachment,
      });
      leaveTypeId = idOf(made, 'leaveTypeId');
      return made;
    },
    () => publish('types', leaveTypeId ?? ''),
    async () => {
      const made = await apiSend('POST', '/leave/policies', ruleOf(spec, leaveTypeId ?? ''));
      leavePolicyId = idOf(made, 'leavePolicyId');
      return made;
    },
    () => publish('policies', leavePolicyId ?? ''),
    () =>
      apiSend('POST', `/leave/policies/${leavePolicyId ?? ''}/assignments`, {
        scope: 'tenant',
        effectiveFrom: ruleStartFor(),
      }),
  ]);
};

export const createLeaveType = async (form: FormData): Promise<void> => {
  const unit = unitOf(text(form, 'unit'));
  const documentAfter = documentLimitMinutes(text(form, 'document'));
  const outcome = await makeType({
    code: codeFor(form),
    name: bilingual(form, 'name'),
    unit,
    paidTreatmentCode: text(form, 'paidTreatmentCode') || 'paid',
    requiresAttachment: text(form, 'document') !== DOCUMENT_RULES[0],
    steps: stepsFrom(form),
    ...(documentAfter === undefined ? {} : { documentBeyondMinutes: documentAfter }),
  });

  return finish(outcome, backOf(form), 'admin.result.leaveTypeCreated');
};

/**
 * The usual leave types (owner ask, 5 Dec 2026), each made as the form above would make it. Types
 * already there are skipped; the first refusal stops the run and is what the person is shown, and
 * the types made before it stay.
 */
export const addUsualLeaveTypes = async (form: FormData): Promise<void> =>
  finish(await addMissingUsualLeaveTypes(), backOf(form), 'admin.result.leaveTypesAdded');

/** The work behind the button, also run for a new company on its first visit (14 Dec 2026). */
export const addMissingUsualLeaveTypes = async (): Promise<WriteOutcome> => {
  const existing = await apiRead<{ readonly items: readonly LeaveTypeView[] }>('/leave/types');
  let outcome: WriteOutcome = { kind: 'ok', value: undefined };

  for (const usual of missingUsualTypes(existing?.items ?? [])) {
    outcome = await makeType({
      code: usual.code,
      name: usual.name,
      unit: usual.unit,
      paidTreatmentCode: usual.paid ? 'paid' : 'unpaid',
      requiresAttachment: usual.documentBeyondMinutes !== undefined,
      steps: usual.steps,
      limits: usual.limits,
      ...(usual.documentBeyondMinutes === undefined
        ? {}
        : { documentBeyondMinutes: usual.documentBeyondMinutes }),
    });
    if (outcome.kind !== 'ok') break;
  }
  return outcome;
};
