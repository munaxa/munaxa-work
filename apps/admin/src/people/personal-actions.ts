'use server';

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

interface Step {
  readonly method: 'POST' | 'PATCH';
  readonly path: string;
  readonly body: Readonly<Record<string, unknown>>;
}

const today = (): string => new Date().toISOString().slice(0, 10);

/** Runs the steps in order and answers the first refusal, else the last answer. */
const run = async (steps: readonly Step[]): Promise<WriteOutcome> => {
  let last: WriteOutcome = { kind: 'ok', value: undefined };
  for (const step of steps) {
    last = await apiSend(step.method, step.path, step.body);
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
 * A document number: the one in force is withdrawn and the new one recorded, only when a new
 * number was typed. Its expiry alone is corrected in place.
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
    ...(currentId === undefined
      ? []
      : [
          {
            method: 'PATCH' as const,
            path: `/people/identifiers/${encodeURIComponent(currentId)}/withdrawal`,
            body: { expectedVersion: version },
          },
        ]),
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
