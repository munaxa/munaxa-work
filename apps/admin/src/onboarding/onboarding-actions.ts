'use server';

import type { PlanSnapshot } from '@work/onboarding/contracts';

import { apiRead } from '../shell/api-request';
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
import { finish, refuse } from '../shell/form-result';

import { planCodeOf, taskBodyOf } from './task-template';

/**
 * HR runs onboarding from the admin website (owner, 10 Dec 2026: "Build hiring"): checklists with
 * their tasks, starting a joiner's onboarding, moving it on, and ticking tasks off. Every write goes
 * to the Onboarding API as the signed-in person, which decides what may happen and when.
 */

const languageOf = (form: FormData): string => optionalText(form, 'lang') ?? 'en';

const versionOf = (form: FormData): number => optionalNumber(form, 'expectedVersion') ?? 0;

/** A new checklist, with its first draft version ready for tasks. Opens the checklist's page. */
export const createPlan = async (form: FormData): Promise<void> => {
  const name = bilingual(form, 'name');
  const created = await apiSend<{ readonly planId: string }>('POST', '/onboarding/plans', {
    code: planCodeOf(name.en),
    name,
  });
  if (created.kind !== 'ok' || created.value === undefined) {
    return finish(created, backOf(form), 'admin.onboarding.planSaved');
  }
  const planId = encodeURIComponent(created.value.planId);
  return finish(
    await apiSend('POST', `/onboarding/plans/${planId}/versions`, {}),
    backOf(form),
    'admin.onboarding.planSaved',
    `/onboarding/plans/${planId}?lang=${languageOf(form)}`,
  );
};

/** A new draft of a published checklist, starting from its current tasks. */
export const draftPlanVersion = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('POST', `/onboarding/plans/${segment(form, 'planId')}/versions`, {
      copyFromPublished: true,
    }),
    backOf(form),
    'admin.onboarding.draftStarted',
  );

/** One task on the draft checklist. */
export const addTask = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const planVersionId = text(form, 'planVersionId');
  const snapshot = await apiRead<PlanSnapshot>(`/onboarding/plans/${segment(form, 'planId')}`);
  const taken = new Set(
    (snapshot?.templates ?? [])
      .filter((template) => template.planVersionId === planVersionId)
      .map((template) => template.code),
  );
  return finish(
    await apiSend(
      'POST',
      `/onboarding/plan-versions/${encodeURIComponent(planVersionId)}/templates`,
      taskBodyOf(form, taken),
    ),
    back,
    'admin.onboarding.taskAdded',
  );
};

/** Takes a task off the draft checklist. */
export const removeTask = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'DELETE',
      `/onboarding/plan-versions/${segment(form, 'planVersionId')}/templates/${segment(form, 'code')}`,
    ),
    backOf(form),
    'admin.onboarding.taskRemoved',
  );

/** Publishes the draft: from now on new joiners get these tasks. */
export const publishPlanVersion = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      `/onboarding/plan-versions/${segment(form, 'planVersionId')}/publication`,
      { expectedVersion: versionOf(form) },
    ),
    backOf(form),
    'admin.onboarding.published',
  );

/** Starts onboarding for a joiner, with the chosen checklist. */
export const startOnboarding = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      '/onboarding/onboardings',
      defined({
        employmentId: text(form, 'employmentId'),
        planId: optionalText(form, 'planId'),
        plannedStartOn: optionalText(form, 'plannedStartOn'),
      }),
    ),
    backOf(form),
    'admin.onboarding.started',
  );

const STEPS: Readonly<Record<string, string>> = {
  draft: 'preboarding',
  preboarding: 'commencement',
  in_progress: 'completion',
};

/** Moves an onboarding to its next stage: before the first day, under way, completed. */
export const advanceOnboarding = async (form: FormData): Promise<void> => {
  const step = STEPS[text(form, 'state')];
  if (step === undefined) return refuse(backOf(form), 'admin.onboarding.cannotAdvance');
  return finish(
    await apiSend('POST', `/onboarding/onboardings/${segment(form, 'onboardingId')}/${step}`, {
      expectedVersion: versionOf(form),
    }),
    backOf(form),
    'admin.onboarding.advanced',
  );
};

/** Marks a task done, or not needed for this joiner. */
export const finishTask = async (form: FormData): Promise<void> => {
  const waive = flag(form, 'waive');
  return finish(
    await apiSend(
      'POST',
      `/onboarding/tasks/${segment(form, 'taskId')}/${waive ? 'waiver' : 'completion'}`,
      waive
        ? { reasonCode: 'not-applicable', expectedVersion: versionOf(form) }
        : { expectedVersion: versionOf(form) },
    ),
    backOf(form),
    waive ? 'admin.onboarding.taskWaived' : 'admin.onboarding.taskDone',
  );
};
