'use server';

import type { RequisitionSnapshot } from '@work/recruitment/contracts';

import { apiRead } from '../shell/api-request';
import { apiSend } from '../shell/api-write';
import {
  backOf,
  bilingual,
  defined,
  optionalBilingual,
  optionalNumber,
  optionalText,
  segment,
  text,
} from '../shell/form-data';
import { finish } from '../shell/form-result';

import { codeOf, REQUISITION_REASONS } from './hiring-codes';

/**
 * HR adds job openings and moves them on (owner test 10 Dec 2026: "nothing can be added under
 * Hiring"; owner: "Build hiring"). Every write goes to the Recruitment API as the signed-in person,
 * which decides who may ask, approve and advertise. Nothing here decides a rule.
 */

const languageOf = (form: FormData): string => optionalText(form, 'lang') ?? 'en';

const requisitionPage = (form: FormData, requisitionId: string): string =>
  `/recruitment/requisitions/${encodeURIComponent(requisitionId)}?lang=${languageOf(form)}`;

/** A new job opening: which job, where, how many people, why, and who asked. Starts as a draft. */
export const createRequisition = async (form: FormData): Promise<void> => {
  const created = await apiSend<{ readonly requisitionId: string }>(
    'POST',
    '/recruitment/requisitions',
    defined({
      positionId: text(form, 'positionId'),
      unitId: text(form, 'unitId'),
      headcountRequested: optionalNumber(form, 'headcount') ?? 1,
      reasonCode: codeOf(text(form, 'reasonCode'), REQUISITION_REASONS, 'new-role'),
      targetStartDate: optionalText(form, 'targetStartDate'),
      requestedByEmploymentId: text(form, 'requestedBy'),
      hiringManagerEmploymentId: optionalText(form, 'hiringManager'),
    }),
  );
  const next =
    created.kind === 'ok' && created.value !== undefined
      ? requisitionPage(form, created.value.requisitionId)
      : undefined;
  return finish(created, backOf(form), 'admin.hiring.requisitionSaved', next);
};

/** Sends the draft for approval. */
export const submitRequisition = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      `/recruitment/requisitions/${segment(form, 'requisitionId')}/submission`,
      {
        expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
      },
    ),
    backOf(form),
    'admin.hiring.requisitionSubmitted',
  );

/** Approves the opening, or turns it down with a note. */
export const decideRequisition = async (form: FormData): Promise<void> => {
  const decision = text(form, 'decision') === 'rejected' ? 'rejected' : 'approved';
  return finish(
    await apiSend(
      'POST',
      `/recruitment/requisitions/${segment(form, 'requisitionId')}/decision`,
      defined({
        decision,
        note: optionalText(form, 'note'),
        expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
      }),
    ),
    backOf(form),
    decision === 'rejected'
      ? 'admin.hiring.requisitionRejected'
      : 'admin.hiring.requisitionApproved',
  );
};

/**
 * Advertises an approved opening: the job advert is written, published at once, and the opening
 * marked as recruiting. Three API calls, in the order the module requires; each refuses on its own.
 */
export const advertiseRequisition = async (form: FormData): Promise<void> => {
  const requisitionId = text(form, 'requisitionId');
  const back = backOf(form);
  const opened = await apiSend<{ readonly vacancyId: string }>(
    'POST',
    '/recruitment/vacancies',
    defined({
      requisitionId,
      title: bilingual(form, 'title'),
      description: optionalBilingual(form, 'description'),
      closesOn: optionalText(form, 'closesOn'),
    }),
  );
  if (opened.kind !== 'ok' || opened.value === undefined) {
    return finish(opened, back, 'admin.hiring.advertised');
  }
  const vacancyId = opened.value.vacancyId;
  const snapshot = await apiRead<RequisitionSnapshot>(
    `/recruitment/requisitions/${encodeURIComponent(requisitionId)}`,
  );
  const vacancy = snapshot?.vacancies.find((each) => each.vacancyId === vacancyId);
  const published = await apiSend(
    'POST',
    `/recruitment/vacancies/${encodeURIComponent(vacancyId)}/publication`,
    { expectedVersion: vacancy?.version ?? 1 },
  );
  if (published.kind !== 'ok' || snapshot?.requisition.status !== 'approved') {
    return finish(published, back, 'admin.hiring.advertised');
  }
  return finish(
    await apiSend(
      'POST',
      `/recruitment/requisitions/${encodeURIComponent(requisitionId)}/opening`,
      { expectedVersion: snapshot.requisition.version },
    ),
    back,
    'admin.hiring.advertised',
  );
};

/** Stops advertising a job advert. Applications already made stay. */
export const closeVacancy = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('POST', `/recruitment/vacancies/${segment(form, 'vacancyId')}/closure`, {
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    'admin.hiring.vacancyClosed',
  );

/** Closes the opening (filled), or cancels it. */
export const closeRequisition = async (form: FormData): Promise<void> => {
  const cancel = text(form, 'cancel') === 'yes';
  return finish(
    await apiSend('POST', `/recruitment/requisitions/${segment(form, 'requisitionId')}/closure`, {
      cancel,
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    cancel ? 'admin.hiring.requisitionCancelled' : 'admin.hiring.requisitionClosed',
  );
};
