'use server';

import type { ApplicationSnapshot } from '@work/recruitment/contracts';

import { apiRead } from '../shell/api-request';
import { apiSend } from '../shell/api-write';
import {
  backOf,
  bilingual,
  defined,
  optionalNumber,
  optionalText,
  segment,
  text,
} from '../shell/form-data';
import { finish } from '../shell/form-result';
import { generatedPersonNumber } from '../people/person-writes';

import {
  CANDIDATE_SOURCES,
  CLOSE_REASONS,
  EMPLOYMENT_TYPES,
  MOVABLE,
  codeOf,
} from './hiring-codes';

/**
 * HR adds candidates and takes each application from received to hired (owner, 10 Dec 2026: "Build
 * hiring"). Every write goes to the Recruitment API as the signed-in person; the module decides the
 * order (no hire without an accepted offer, no offer sent before it is approved).
 */

const languageOf = (form: FormData): string => optionalText(form, 'lang') ?? 'en';

const versionOf = (form: FormData): number => optionalNumber(form, 'expectedVersion') ?? 0;

/** A new candidate, and their application to the chosen job advert when one is picked. */
export const addCandidate = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const sourceCode = codeOf(text(form, 'sourceCode'), CANDIDATE_SOURCES, 'website');
  const created = await apiSend<{ readonly candidateId: string }>(
    'POST',
    '/recruitment/candidates',
    defined({
      displayName: bilingual(form, 'name'),
      email: text(form, 'email'),
      phone: optionalText(form, 'phone'),
      sourceCode,
    }),
  );
  const vacancyId = optionalText(form, 'vacancyId');
  if (created.kind !== 'ok' || created.value === undefined || vacancyId === undefined) {
    return finish(created, back, 'admin.hiring.candidateSaved');
  }
  const applied = await apiSend<{ readonly applicationId: string }>(
    'POST',
    '/recruitment/applications',
    { candidateId: created.value.candidateId, vacancyId, sourceCode },
  );
  const next =
    applied.kind === 'ok' && applied.value !== undefined
      ? `/recruitment/applications/${encodeURIComponent(applied.value.applicationId)}?lang=${languageOf(form)}`
      : undefined;
  return finish(applied, back, 'admin.hiring.candidateSaved', next);
};

/** Moves the application to another step (screening, shortlisted, interviewing, evaluated). */
export const moveApplication = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('POST', `/recruitment/applications/${segment(form, 'applicationId')}/stage`, {
      status: codeOf(text(form, 'status'), MOVABLE, 'screening'),
      expectedVersion: versionOf(form),
    }),
    backOf(form),
    'admin.hiring.moved',
  );

/** Turns the application down with a reason, or records that the candidate withdrew. */
export const closeApplication = async (form: FormData): Promise<void> => {
  const outcome = text(form, 'outcome') === 'withdrawn' ? 'withdrawn' : 'rejected';
  return finish(
    await apiSend(
      'POST',
      `/recruitment/applications/${segment(form, 'applicationId')}/closure`,
      defined({
        outcome,
        reasonCode:
          outcome === 'rejected'
            ? codeOf(text(form, 'reasonCode'), CLOSE_REASONS, 'not-suitable')
            : undefined,
        note: optionalText(form, 'note'),
        expectedVersion: versionOf(form),
      }),
    ),
    backOf(form),
    outcome === 'withdrawn' ? 'admin.hiring.withdrawn' : 'admin.hiring.rejected',
  );
};

/** An offer: written and sent for approval in one step, as HR fills one form. */
export const makeOffer = async (form: FormData): Promise<void> => {
  const applicationId = text(form, 'applicationId');
  const back = backOf(form);
  const drafted = await apiSend<{ readonly offerId: string }>(
    'POST',
    '/recruitment/offers',
    defined({
      applicationId,
      proposedStartDate: text(form, 'startDate'),
      expiresOn: optionalText(form, 'expiresOn'),
      proposedEmploymentTypeCode: codeOf(
        text(form, 'employmentType'),
        EMPLOYMENT_TYPES,
        'full-time',
      ),
    }),
  );
  if (drafted.kind !== 'ok' || drafted.value === undefined) {
    return finish(drafted, back, 'admin.hiring.offerSent');
  }
  const offerId = drafted.value.offerId;
  const snapshot = await apiRead<ApplicationSnapshot>(
    `/recruitment/applications/${encodeURIComponent(applicationId)}`,
  );
  const offer = snapshot?.offers.find((each) => each.offerId === offerId);
  return finish(
    await apiSend('POST', `/recruitment/offers/${encodeURIComponent(offerId)}/submission`, {
      expectedVersion: offer?.version ?? 1,
    }),
    back,
    'admin.hiring.offerSent',
  );
};

/** Approves the offer's terms, or turns them down. */
export const decideOffer = async (form: FormData): Promise<void> => {
  const decision = text(form, 'decision') === 'rejected' ? 'rejected' : 'approved';
  return finish(
    await apiSend('POST', `/recruitment/offers/${segment(form, 'offerId')}/decision`, {
      decision,
      expectedVersion: versionOf(form),
    }),
    backOf(form),
    decision === 'rejected' ? 'admin.hiring.offerRejected' : 'admin.hiring.offerApproved',
  );
};

/** Gives the approved offer to the candidate; the application moves to "offered". */
export const issueOffer = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('POST', `/recruitment/offers/${segment(form, 'offerId')}/issue`, {
      expectedVersion: versionOf(form),
      expectedApplicationVersion: optionalNumber(form, 'applicationVersion') ?? 0,
    }),
    backOf(form),
    'admin.hiring.offerIssued',
  );

/** What the candidate answered. */
export const answerOffer = async (form: FormData): Promise<void> => {
  const response = text(form, 'response') === 'declined' ? 'declined' : 'accepted';
  return finish(
    await apiSend('POST', `/recruitment/offers/${segment(form, 'offerId')}/response`, {
      response,
      expectedVersion: versionOf(form),
    }),
    backOf(form),
    response === 'declined' ? 'admin.hiring.offerDeclined' : 'admin.hiring.offerAccepted',
  );
};

/**
 * The hire: the candidate becomes a person and an employee. Their HR record number is filled in the
 * same way "New employee" fills it, so HR is never asked for it.
 */
export const hireCandidate = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      `/recruitment/applications/${segment(form, 'applicationId')}/hire`,
      defined({
        startDate: optionalText(form, 'startDate'),
        employmentTypeCode: codeOf(text(form, 'employmentType'), EMPLOYMENT_TYPES, 'full-time'),
        personNumber: generatedPersonNumber(),
        expectedVersion: versionOf(form),
      }),
    ),
    backOf(form),
    'admin.hiring.hired',
  );
