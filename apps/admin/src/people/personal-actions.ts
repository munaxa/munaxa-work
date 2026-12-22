'use server';

import type { PersonProfileView } from '@work/people/contracts';

import { apiRead } from '../shell/api-request';
import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, defined, optionalText, segment, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * The Change panels of the Personal tab (owner 22 Dec 2026: "where can I change his national ID,
 * or birthdate…"; "I should be able to modify all required hiring information"). Each one is
 * People's own operation behind its own permission (`people.person.manage` for the record,
 * `people.identifier.manage` for a document number, `people.nationality.manage`,
 * `people.capability.manage`, `people.history.manage`); People validates and keeps the history.
 * A number is never overwritten: the old one is withdrawn and the new one recorded.
 */

type Step =
  | {
      readonly method: 'POST' | 'PATCH';
      readonly path: string;
      readonly body: Readonly<Record<string, unknown>>;
    }
  /** Withdraw an old number, at the version it has once the new one is recorded. */
  | { readonly withdraw: string; readonly personId: string };

const today = (): string => new Date().toISOString().slice(0, 10);

/**
 * Recording a new primary number demotes the old one, which moves its version on, so the old one is
 * withdrawn at the version People holds now rather than the one the panel was opened with.
 */
const withdrawal = async (identifierId: string, personId: string): Promise<WriteOutcome> => {
  const profile = await apiRead<PersonProfileView>(`/people/${personId}/profile`);
  const held = profile?.identifiers?.find((one) => one.identifierId === identifierId);
  if (held === undefined || held.withdrawn) return { kind: 'ok', value: undefined };
  return apiSend('PATCH', `/people/identifiers/${encodeURIComponent(identifierId)}/withdrawal`, {
    expectedVersion: held.version,
  });
};

/** Runs the steps in order and answers the first refusal, else the last answer. */
const run = async (steps: readonly Step[]): Promise<WriteOutcome> => {
  let last: WriteOutcome = { kind: 'ok', value: undefined };
  for (const step of steps) {
    last =
      'withdraw' in step
        ? await withdrawal(step.withdraw, step.personId)
        : await apiSend(step.method, step.path, step.body);
    if (last.kind !== 'ok') return last;
  }
  return last;
};

/** A changed value, compared with the one the panel was opened with. */
const changed = (form: FormData, name: string): string | undefined => {
  const value = optionalText(form, name);
  return value !== undefined && value !== optionalText(form, `was.${name}`) ? value : undefined;
};

/**
 * A document number: when a new one was typed it is recorded first, and only then is the old one
 * withdrawn, so a refused number never leaves the person with none. Its expiry alone is corrected
 * in place.
 */
const identifierSteps = (form: FormData, personId: string, type: string): Step[] => {
  const value = optionalText(form, `${type}.value`);
  const currentId = optionalText(form, `${type}.id`);
  const version = Number(optionalText(form, `${type}.version`) ?? '0');
  const expiresOn = optionalText(form, `${type}.expiresOn`);
  if (value === undefined) {
    return currentId === undefined || expiresOn === undefined
      ? []
      : [
          {
            method: 'PATCH',
            path: `/people/identifiers/${encodeURIComponent(currentId)}`,
            body: { expiresOn, expectedVersion: version },
          },
        ];
  }
  return [
    {
      method: 'POST',
      path: `/people/${personId}/identifiers`,
      body: defined({
        identifierType: type,
        value,
        issuingCountry: optionalText(form, `${type}.issuingCountry`),
        expiresOn,
        isPrimary: true,
      }),
    },
    ...(currentId === undefined ? [] : [{ withdraw: currentId, personId }]),
  ];
};

/** Mother's name, date and place of birth, gender, then name, nationality and national number. */
export const saveIdentity = async (form: FormData): Promise<void> => {
  const personId = segment(form, 'personId');
  const legalName = { en: text(form, 'legalName.en'), ar: text(form, 'legalName.ar') };
  const nameChanged =
    legalName.en !== text(form, 'was.legalName.en') ||
    legalName.ar !== text(form, 'was.legalName.ar');
  const nationality = changed(form, 'nationality');
  const steps: Step[] = [
    {
      method: 'PATCH',
      path: `/people/${personId}`,
      body: defined({
        motherName: text(form, 'motherName'),
        dateOfBirth: optionalText(form, 'dateOfBirth'),
        placeOfBirth: optionalText(form, 'placeOfBirth'),
        genderCode: optionalText(form, 'genderCode'),
        expectedVersion: Number(text(form, 'expectedVersion')),
      }),
    },
    ...(nameChanged
      ? [
          {
            method: 'POST' as const,
            path: `/people/${personId}/names`,
            body: { legalName, effectiveFrom: today() },
          },
        ]
      : []),
    ...(nationality === undefined
      ? []
      : [
          {
            method: 'POST' as const,
            path: `/people/${personId}/nationalities`,
            body: { countryCode: nationality.toUpperCase(), isPrimary: true },
          },
        ]),
    ...identifierSteps(form, personId, 'national-id'),
  ];
  return finish(await run(steps), backOf(form), 'admin.personal.saved');
};

/** Marital status, spouse and children. A blank spouse name clears it. */
export const saveFamily = async (form: FormData): Promise<void> => {
  const children = Array.from({ length: 20 }, (_, index) => index)
    .map((index) => ({
      name: text(form, `child.${String(index)}.name`),
      dateOfBirth: optionalText(form, `child.${String(index)}.dateOfBirth`),
    }))
    .filter((child) => child.name !== '')
    .map((child) => defined(child));
  return finish(
    await apiSend(
      'PATCH',
      `/people/${segment(form, 'personId')}`,
      defined({
        maritalStatusCode: optionalText(form, 'maritalStatusCode'),
        spouseName: text(form, 'spouseName'),
        children,
        expectedVersion: Number(text(form, 'expectedVersion')),
      }),
    ),
    backOf(form),
    'admin.personal.saved',
  );
};

/** The kinds of document number a panel may change; anything else in the form is ignored. */
const DOCUMENT_TYPES = new Set([
  'social-security-number',
  'passport',
  'work-permit',
  'residence-permit',
]);

/** Document numbers (social security, passport, work and residence permits), one panel at once. */
export const saveDocuments = async (form: FormData): Promise<void> => {
  const personId = segment(form, 'personId');
  const types = form
    .getAll('identifierType')
    .map(String)
    .filter((type) => DOCUMENT_TYPES.has(type));
  return finish(
    await run(types.flatMap((type) => identifierSteps(form, personId, type))),
    backOf(form),
    'admin.personal.saved',
  );
};

/** Military service, for Jordanian men. Blank clears it. */
export const saveMilitaryService = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/people/${segment(form, 'personId')}`, {
      militaryServiceCode: text(form, 'militaryServiceCode'),
      expectedVersion: Number(text(form, 'expectedVersion')),
    }),
    backOf(form),
    'admin.personal.saved',
  );

/** A school, a past job or a certificate, in both languages. */
export const addBackground = async (form: FormData): Promise<void> => {
  const both = (name: string): { en: string; ar: string } => {
    const en = text(form, `${name}.en`);
    const ar = text(form, `${name}.ar`);
    return { en: en || ar, ar: ar || en };
  };
  return finish(
    await apiSend(
      'POST',
      `/people/${segment(form, 'personId')}/history`,
      defined({
        kind: text(form, 'kind'),
        organizationName: both('organizationName'),
        title: both('title'),
        fromDate: text(form, 'fromDate'),
        toDate: optionalText(form, 'toDate'),
      }),
    ),
    backOf(form),
    'admin.personal.saved',
  );
};

/** A language the person speaks, and how well. */
export const addLanguage = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('POST', `/people/${segment(form, 'personId')}/capabilities`, {
      kind: 'language',
      capabilityCode: text(form, 'capabilityCode'),
      level: text(form, 'level'),
    }),
    backOf(form),
    'admin.personal.saved',
  );
