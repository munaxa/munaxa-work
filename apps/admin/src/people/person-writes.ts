import { apiSend, type WriteOutcome } from '../shell/api-write';
import { bilingual, defined, flag, optionalBilingual, optionalText } from '../shell/form-data';

/**
 * Recording a new person from a form, shared by "Add a person" and step 1 of "New employee".
 *
 * Not a server action module on purpose: these are steps the actions compose, and a function
 * exported from a `'use server'` file would become an endpoint of its own.
 */

export interface PersonAdded {
  /** The first refusal, or the person's creation when everything was recorded. */
  readonly outcome: WriteOutcome<unknown>;
  /** Present once the person exists, even when a later detail was refused. */
  readonly personId?: string;
}

/** The identifier, nationality and contact points, in order. Answers the first refusal, or nothing. */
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
  const nationality = optionalText(form, 'nationality');
  if (nationality !== undefined) {
    steps.push({
      path: `/people/${id}/nationalities`,
      body: { countryCode: nationality.toUpperCase(), isPrimary: true },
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
 * A person number for a record HR did not number (owner test, 9 Dec 2026: "New employee" no longer
 * asks for one). `P-` and the day, then six random letters and digits: unique enough that a clash
 * is a once-in-millions event, and the API refuses a clash by name rather than merging two records.
 */
export const generatedPersonNumber = (now: Date = new Date()): string => {
  const day = now.toISOString().slice(0, 10).replace(/-/g, '');
  const random = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `P-${day}-${random}`;
};

/** Creates the person, then records each detail the form carries. */
export const addPerson = async (form: FormData): Promise<PersonAdded> => {
  const created = await apiSend<{ readonly personId?: string }>(
    'POST',
    '/people',
    defined({
      personNumber: optionalText(form, 'personNumber') ?? generatedPersonNumber(),
      legalName: bilingual(form, 'legalName'),
      preferredName: optionalBilingual(form, 'preferredName'),
      dateOfBirth: optionalText(form, 'dateOfBirth'),
      effectiveFrom: optionalText(form, 'effectiveFrom'),
      acknowledgedDuplicates: flag(form, 'acknowledgedDuplicates') ? true : undefined,
    }),
  );
  const personId = created.kind === 'ok' ? created.value?.personId : undefined;
  if (created.kind !== 'ok' || personId === undefined) return { outcome: created };
  const refused = await addDetails(form, encodeURIComponent(personId));
  return { outcome: refused ?? created, personId };
};
