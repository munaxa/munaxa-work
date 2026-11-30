'use server';

import { apiSend } from '../shell/api-write';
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

/** Activates, suspends or reinstates a job. */
export const changeEmploymentStatus = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/employments/${segment(form, 'employmentId')}/status`,
    defined({
      status: text(form, 'status'),
      reasonCode: optionalText(form, 'reasonCode'),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
  );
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
