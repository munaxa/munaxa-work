'use server';

import type { LetterTemplateVersionView, LetterTemplateView } from '@work/letters/contracts';

import { apiSend } from '../shell/api-write';
import {
  backOf,
  bilingual,
  flag,
  optionalNumber,
  optionalText,
  segment,
  text,
} from '../shell/form-data';
import { apiRead } from '../shell/api-request';
import { finish, refuse } from '../shell/form-result';
import { codeFrom, CATEGORIES, placeholdersOf, sourcesOf } from './letter-text';

/**
 * HR sets up the letters employees may ask for, and answers their requests (owner, 9 Dec 2026:
 * "Ask for a letter" in the app needs letters to exist). Every write goes to the Letters API as the
 * signed-in person; the API decides who may author, approve and issue.
 */

const lettersHome = (form: FormData): string =>
  `/letters?lang=${optionalText(form, 'lang') ?? 'en'}`;

/**
 * A new letter: the letter type, its first text in both languages, and, when HR ticks it,
 * published at once so employees can ask for it.
 */
export const createLetter = async (form: FormData): Promise<void> => {
  const name = bilingual(form, 'name');
  const body = bilingual(form, 'body');
  const category = text(form, 'category');
  const defined = await apiSend<LetterTemplateView>('POST', '/letters/templates', {
    code: codeFrom(name.en),
    name,
    category: CATEGORIES.includes(category) ? category : 'other',
    requiresApproval: flag(form, 'requiresApproval'),
    employeeRequestable: flag(form, 'employeeRequestable'),
  });
  if (defined.kind !== 'ok' || defined.value === undefined) {
    return finish(defined, backOf(form), 'admin.letters.saved');
  }
  const variables = placeholdersOf(`${body.en}\n${body.ar}`);
  const drafted = await apiSend<LetterTemplateVersionView>(
    'POST',
    `/letters/templates/${encodeURIComponent(defined.value.letterTemplateId)}/versions`,
    { body, variables, exposedFields: sourcesOf(variables) },
  );
  if (drafted.kind !== 'ok' || drafted.value === undefined || !flag(form, 'publish')) {
    return finish(drafted, backOf(form), 'admin.letters.saved', lettersHome(form));
  }
  return finish(
    await apiSend(
      'POST',
      `/letters/templates/versions/${encodeURIComponent(drafted.value.letterTemplateVersionId)}/status`,
      { status: 'published', expectedVersion: drafted.value.version },
    ),
    backOf(form),
    'admin.letters.published',
    lettersHome(form),
  );
};

/** Publishes a draft text, or retires a published one (letters already issued stay as they are). */
export const moveLetterVersion = async (form: FormData): Promise<void> => {
  const status = text(form, 'status') === 'retired' ? 'retired' : 'published';
  return finish(
    await apiSend('POST', `/letters/templates/versions/${segment(form, 'versionId')}/status`, {
      status,
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    status === 'retired' ? 'admin.letters.retired' : 'admin.letters.published',
  );
};

/** Approves or turns down a letter request that needs approval. */
export const decideLetter = async (form: FormData): Promise<void> => {
  const decision = text(form, 'decision') === 'rejected' ? 'rejected' : 'approved';
  return finish(
    await apiSend('POST', `/letters/requests/${segment(form, 'requestId')}/decisions`, {
      decision,
    }),
    backOf(form),
    decision === 'rejected' ? 'admin.letters.rejected' : 'admin.letters.approved',
  );
};

/** Issues the letter: its text is filled in and frozen, and the employee can open it. */
export const issueLetter = async (form: FormData): Promise<void> => {
  const signatory = optionalText(form, 'signatory');
  return finish(
    await apiSend(
      'POST',
      `/letters/requests/${segment(form, 'requestId')}/issue`,
      signatory === undefined ? {} : { signatory },
    ),
    backOf(form),
    'admin.letters.issued',
  );
};

const requestBody = (
  form: FormData,
  employmentId: string,
  personId: string,
): Record<string, string> => {
  const addressee = optionalText(form, 'addressee');
  const purpose = optionalText(form, 'purpose');
  return {
    letterTemplateId: text(form, 'letterTemplateId'),
    employmentId,
    personId,
    locale: text(form, 'locale') === 'ar' ? 'ar' : 'en',
    ...(addressee === undefined ? {} : { addressee }),
    ...(purpose === undefined ? {} : { purpose }),
  };
};

/**
 * HR issues a letter nobody asked for in the app (owner, 13 Dec 2026: "+ Issue a letter"). It is
 * the Letters API's own request on the employee's behalf, then the issue: a letter type that needs
 * approval waits for an approver like any other request, and the API checks every step.
 */
export const issueNewLetter = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const employmentId = segment(form, 'employmentId');
  const job = await apiRead<{ readonly employment?: { readonly personId?: string } }>(
    `/employments/${employmentId}`,
  );
  const personId = job?.employment?.personId;
  if (personId === undefined) return refuse(back, 'admin.letters.problem.employee');
  const requested = await apiSend<{ readonly letterRequestId: string; readonly status: string }>(
    'POST',
    '/letters/requests',
    requestBody(form, employmentId, personId),
  );
  if (requested.kind !== 'ok' || requested.value === undefined) {
    return finish(requested, back, 'admin.letters.issued');
  }
  if (requested.value.status === 'pending_approval') {
    return finish(requested, back, 'admin.letters.waitsApproval', lettersHome(form));
  }
  return finish(
    await apiSend('POST', `/letters/requests/${requested.value.letterRequestId}/issue`, {}),
    back,
    'admin.letters.issued',
    `/letters?view=issued&lang=${optionalText(form, 'lang') ?? 'en'}`,
  );
};
