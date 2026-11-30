'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import {
  backOf,
  bilingual,
  defined,
  flag,
  optionalBilingual,
  optionalNumber,
  optionalText,
  segment,
  text,
} from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * What the People screens can change, as the signed-in person (C-2).
 *
 * Each action is one form: it shapes the body the API names, sends it with the person's own
 * credential, and returns to the page with what happened. The API checks the permission
 * (`people.person.manage`, `people.identifier.manage`, `people.contact.manage`), validates the body,
 * runs duplicate detection and refuses what it must; nothing here decides any of that.
 */

/** The identifier and contact points, in order. Answers the first refusal, or nothing. */
const addDetails = async (form: FormData, id: string): Promise<WriteOutcome | undefined> => {
  const effectiveFrom =
    optionalText(form, 'effectiveFrom') ?? new Date().toISOString().slice(0, 10);
  const identifier = optionalText(form, 'nationalId');
  const steps: { readonly path: string; readonly body: Readonly<Record<string, unknown>> }[] = [];
  if (identifier !== undefined) {
    steps.push({
      path: `/people/${id}/identifiers`,
      body: {
        identifierType: optionalText(form, 'identifierType') ?? 'national-id',
        value: identifier,
        ...defined({ issuingCountry: optionalText(form, 'issuingCountry') }),
        isPrimary: true,
      },
    });
  }
  for (const [channel, field] of [
    ['email', 'workEmail'],
    ['mobile', 'mobile'],
  ] as const) {
    const value = optionalText(form, field);
    if (value === undefined) continue;
    steps.push({
      path: `/people/${id}/contacts`,
      body: { channel, purpose: 'work', value, isPrimary: true, effectiveFrom },
    });
  }
  for (const step of steps) {
    const recorded = await apiSend('POST', step.path, step.body);
    if (recorded.kind !== 'ok') return recorded;
  }
  return undefined;
};

/**
 * Adds a person, then the identifiers and contact points the form carried.
 *
 * The person is created first because the others hang off its identifier. If a later step is
 * refused (a malformed email, say) the person still exists, and the message says which step failed
 * so it can be added from the person's record rather than by creating them twice.
 */
export const createPerson = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const created = await apiSend<{ readonly personId?: string }>(
    'POST',
    '/people',
    defined({
      personNumber: text(form, 'personNumber'),
      legalName: bilingual(form, 'legalName'),
      preferredName: optionalBilingual(form, 'preferredName'),
      dateOfBirth: optionalText(form, 'dateOfBirth'),
      effectiveFrom: optionalText(form, 'effectiveFrom'),
      acknowledgedDuplicates: flag(form, 'acknowledgedDuplicates') ? true : undefined,
    }),
  );
  const personId = created.kind === 'ok' ? created.value?.personId : undefined;
  if (created.kind !== 'ok' || personId === undefined) {
    return finish(created, back, 'admin.result.personCreated');
  }

  const refused = await addDetails(form, encodeURIComponent(personId));
  if (refused !== undefined) return finish(refused, back, 'admin.result.personCreated');
  return finish(created, back, 'admin.result.personCreated', optionalText(form, 'next'));
};

/** Moves a person through their lifecycle: a draft is activated once their details are right (L-7). */
export const changePersonStatus = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('PATCH', `/people/${segment(form, 'personId')}/status`, {
    status: text(form, 'status'),
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return finish(outcome, backOf(form), 'admin.result.personStatusChanged');
};
