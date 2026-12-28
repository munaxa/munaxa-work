import { apiRead } from '../shell/api-request';
import { apiSend, type WriteOutcome } from '../shell/api-write';
import { defined, optionalNumber, optionalText, text } from '../shell/form-data';

/**
 * Recording a new job from a form, shared by "Give someone a job" and step 2 of "New employee".
 *
 * Not a server action module on purpose: these are steps the actions compose, and a function
 * exported from a `'use server'` file would become an endpoint of its own.
 */

export interface JobAdded {
  /** The first refusal, or the job's creation when everything was recorded. */
  readonly outcome: WriteOutcome<unknown>;
  /** Present once the job exists, even when a later detail (placement, contract) was refused. */
  readonly employmentId?: string;
}

/**
 * The contract that goes with a new job, when the form gave its weekly hours.
 *
 * Leave counts a day as the contracted weekly hours spread over the working week, so a job with no
 * contracted hours cannot take a day of leave. Asking for them with the job, not later on a screen
 * somebody has to find, is what keeps a new company's first leave request from being refused.
 */
const recordContract = async (
  employmentId: string,
  form: FormData,
): Promise<WriteOutcome | undefined> => {
  const hours = optionalNumber(form, 'workingHoursPerWeek');
  if (hours === undefined) return undefined;
  return apiSend('POST', `/employments/${encodeURIComponent(employmentId)}/contracts`, {
    contractTypeCode: optionalText(form, 'contractTypeCode') ?? 'indefinite',
    startDate: text(form, 'startDate'),
    workingHoursPerWeek: hours,
  });
};

const place = async (employmentId: string, form: FormData): Promise<WriteOutcome | undefined> => {
  const unitId = optionalText(form, 'unitId');
  if (unitId === undefined) return undefined;
  return apiSend(
    'POST',
    `/employments/${encodeURIComponent(employmentId)}/assignments`,
    defined({
      unitId,
      positionId: optionalText(form, 'positionId'),
      effectiveFrom: text(form, 'startDate'),
    }),
  );
};

const nameManager = async (
  employmentId: string,
  form: FormData,
): Promise<WriteOutcome | undefined> => {
  const managerEmploymentId = optionalText(form, 'managerEmploymentId');
  if (managerEmploymentId === undefined) return undefined;
  return apiSend('POST', `/employments/${encodeURIComponent(employmentId)}/manager`, {
    managerEmploymentId,
    effectiveFrom: text(form, 'startDate'),
  });
};

/** Creates the job, then places it, records its contract and names its manager, in that order. */
export const addJob = async (form: FormData): Promise<JobAdded> => {
  const created = await apiSend<{ readonly employmentId?: string }>(
    'POST',
    '/employments',
    defined({
      personId: text(form, 'personId'),
      employmentTypeCode: text(form, 'employmentTypeCode'),
      employmentCategoryCode: optionalText(form, 'employmentCategoryCode'),
      employmentClassCode: optionalText(form, 'employmentClassCode'),
      employmentNumber: optionalText(form, 'employmentNumber'),
      startDate: text(form, 'startDate'),
    }),
  );
  const employmentId = created.kind === 'ok' ? created.value?.employmentId : undefined;
  if (created.kind !== 'ok' || employmentId === undefined) return { outcome: created };
  for (const step of [place, recordContract, nameManager]) {
    const recorded = await step(employmentId, form);
    if (recorded !== undefined && recorded.kind !== 'ok')
      return { outcome: recorded, employmentId };
  }
  return { outcome: created, employmentId };
};

/**
 * A person whose job has started is no longer a draft (walkthrough 2 Dec, F3): every hired person
 * stayed "Draft, not yet active" beside an active job. Best effort, and only from draft: the job has
 * started whatever People answers, and a person HR archived is never brought back by it.
 */
export const activateDraftPerson = async (employmentId: string): Promise<void> => {
  const read = await apiRead<{ readonly employment?: { readonly personId?: string } }>(
    `/employments/${encodeURIComponent(employmentId)}`,
  );
  const personId = read?.employment?.personId;
  if (personId === undefined) return;
  const path = `/people/${encodeURIComponent(personId)}`;
  const person = await apiRead<{ readonly status?: string; readonly version?: number }>(path);
  if (person?.status !== 'draft' || person.version === undefined) return;
  await apiSend('PATCH', `${path}/status`, { status: 'active', expectedVersion: person.version });
};

/**
 * Starts a job that is still a draft, and makes its person active with it. Reads the job's current
 * version first, because placing it and recording its contract may have moved it on.
 */
export const startJob = async (employmentId: string): Promise<WriteOutcome<unknown>> => {
  const read = await apiRead<{
    readonly employment?: { readonly status?: string; readonly version?: number };
  }>(`/employments/${encodeURIComponent(employmentId)}`);
  const job = read?.employment;
  if (job?.status === 'active') return { kind: 'ok', value: undefined };
  const outcome = await apiSend('POST', `/employments/${encodeURIComponent(employmentId)}/status`, {
    status: 'active',
    expectedVersion: job?.version ?? 0,
  });
  if (outcome.kind === 'ok') await activateDraftPerson(employmentId);
  return outcome;
};
