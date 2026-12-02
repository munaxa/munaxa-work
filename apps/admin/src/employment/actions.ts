'use server';

import { apiRead } from '../shell/api-request';
import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, defined, optionalNumber, optionalText, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * What the Employment screens can change, as the signed-in person (C-2).
 *
 * Giving a person a job, placing it in a department and position, naming its manager, and moving it
 * through its lifecycle. Each is the API's own operation with its own permission
 * (`employment.employment.manage`, `employment.assignment.manage`,
 * `employment.reporting-line.manage`, `employment.employment.status.change`,
 * `employment.employment.end`); the API decides, and the screen reports what it answered.
 */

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

/** Creates a job for a person and, when the form named one, places it straight away. */
export const createEmployment = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const created = await apiSend<{ readonly employmentId?: string }>(
    'POST',
    '/employments',
    defined({
      personId: text(form, 'personId'),
      employmentTypeCode: text(form, 'employmentTypeCode'),
      employmentCategoryCode: optionalText(form, 'employmentCategoryCode'),
      externalEmployeeNumber: optionalText(form, 'externalEmployeeNumber'),
      startDate: text(form, 'startDate'),
    }),
  );
  const employmentId = created.kind === 'ok' ? created.value?.employmentId : undefined;
  if (created.kind !== 'ok' || employmentId === undefined) {
    return finish(created, back, 'admin.result.employmentCreated');
  }
  const record = `/employment/${encodeURIComponent(employmentId)}?lang=${optionalText(form, 'lang') ?? 'en'}`;

  const unitId = optionalText(form, 'unitId');
  if (unitId !== undefined) {
    const placed = await apiSend(
      'POST',
      `/employments/${encodeURIComponent(employmentId)}/assignments`,
      defined({
        unitId,
        positionId: optionalText(form, 'positionId'),
        effectiveFrom: text(form, 'startDate'),
      }),
    );
    // The job exists either way; a refused placement is reported on the job's own record, where
    // the placement form is.
    if (placed.kind !== 'ok') return finish(placed, record, 'admin.result.employmentCreated');
  }
  const contract = await recordContract(employmentId, form);
  if (contract !== undefined && contract.kind !== 'ok') {
    return finish(contract, record, 'admin.result.employmentCreated');
  }
  return finish(created, back, 'admin.result.employmentCreated', record);
};

/** Places a job in the organization, or transfers it when it already has a placement. */
export const placeEmployment = async (form: FormData): Promise<void> => {
  const transfer = text(form, 'mode') === 'transfer';
  const outcome = await apiSend(
    'POST',
    `/employments/${segment(form, 'employmentId')}/assignments${transfer ? '/change' : ''}`,
    defined({
      unitId: text(form, 'unitId'),
      positionId: optionalText(form, 'positionId'),
      effectiveFrom: optionalText(form, 'effectiveFrom'),
      reasonCode: transfer ? (optionalText(form, 'reasonCode') ?? 'transfer') : undefined,
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.employmentPlaced');
};

/** Names who a job reports to, by the manager's own job. */
export const setManager = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/employments/${segment(form, 'employmentId')}/manager`,
    defined({
      managerEmploymentId: text(form, 'managerEmploymentId'),
      effectiveFrom: optionalText(form, 'effectiveFrom'),
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.managerSet');
};

/**
 * A person whose job has started is no longer a draft (walkthrough 2 Dec, F3): every hired person
 * stayed "Draft, not yet active" beside an active job. Best effort, and only from draft: the job has
 * started whatever People answers, and a person HR archived is never brought back by it.
 */
const activateDraftPerson = async (employmentId: string): Promise<void> => {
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

/** Activates, suspends or reinstates a job. */
export const changeEmploymentStatus = async (form: FormData): Promise<void> => {
  const status = text(form, 'status');
  const outcome = await apiSend(
    'POST',
    `/employments/${segment(form, 'employmentId')}/status`,
    defined({
      status,
      reasonCode: optionalText(form, 'reasonCode'),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
  );
  if (outcome.kind === 'ok' && status === 'active') {
    await activateDraftPerson(text(form, 'employmentId'));
  }
  return finish(outcome, backOf(form), 'admin.result.employmentStatusChanged');
};

/** Ends a job: terminal, dated and explained. */
export const endEmployment = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/employments/${segment(form, 'employmentId')}/end`,
    defined({
      endDate: text(form, 'endDate'),
      endReasonCode: text(form, 'endReasonCode'),
      note: optionalText(form, 'note'),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.employmentEnded');
};
