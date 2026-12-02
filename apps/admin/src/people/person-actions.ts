'use server';

import { apiSend } from '../shell/api-write';
import {
  backOf,
  bilingual,
  defined,
  flag,
  optionalBilingual,
  optionalText,
  segment,
  text,
} from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * Keeping a person's profile up to date from their page (walkthrough 2 Dec, F11).
 *
 * After a person was added nothing in the app could change their contact details, address,
 * emergency contact or name. Each change here is People's own operation behind its own permission
 * (`people.contact.manage`, `people.address.manage`, `people.emergency-contact.manage`,
 * `people.person.manage`); People validates it and keeps the history. Nothing is overwritten: a
 * new value starts on its date and an old one is closed, so "what was their address in March" is
 * still answerable.
 */

const today = (): string => new Date().toISOString().slice(0, 10);
const startOf = (form: FormData): string => optionalText(form, 'effectiveFrom') ?? today();

export const addPersonContact = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('POST', `/people/${segment(form, 'personId')}/contacts`, {
      channel: text(form, 'channel'),
      purpose: text(form, 'purpose'),
      value: text(form, 'value'),
      isPrimary: flag(form, 'isPrimary'),
      effectiveFrom: startOf(form),
    }),
    backOf(form),
    'admin.result.contactAdded',
  );

export const closePersonContact = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/people/contacts/${segment(form, 'contactId')}/closure`, {
      effectiveTo: today(),
      expectedVersion: Number(text(form, 'expectedVersion')),
    }),
    backOf(form),
    'admin.result.contactClosed',
  );

export const addPersonAddress = async (form: FormData): Promise<void> => {
  const line = bilingual(form, 'line');
  const region = optionalBilingual(form, 'region');
  return finish(
    await apiSend(
      'POST',
      `/people/${segment(form, 'personId')}/addresses`,
      defined({
        kind: text(form, 'kind'),
        lines: [{ en: line.en, ar: line.ar || line.en }],
        city: bilingual(form, 'city'),
        region,
        postalCode: optionalText(form, 'postalCode'),
        countryCode: (optionalText(form, 'countryCode') ?? 'JO').toUpperCase(),
        effectiveFrom: startOf(form),
      }),
    ),
    backOf(form),
    'admin.result.addressAdded',
  );
};

export const addEmergencyContact = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'POST',
      `/people/${segment(form, 'personId')}/emergency-contacts`,
      defined({
        name: bilingual(form, 'name'),
        relationshipCode: text(form, 'relationshipCode'),
        telephone: text(form, 'telephone'),
        email: optionalText(form, 'email'),
        effectiveFrom: startOf(form),
      }),
    ),
    backOf(form),
    'admin.result.emergencyContactAdded',
  );

/** A corrected or changed legal name, from a date; the previous one stays in the history. */
export const recordPersonName = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('POST', `/people/${segment(form, 'personId')}/names`, {
      legalName: bilingual(form, 'legalName'),
      effectiveFrom: startOf(form),
    }),
    backOf(form),
    'admin.result.nameRecorded',
  );
