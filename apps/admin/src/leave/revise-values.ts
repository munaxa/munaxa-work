import type { PolicyLimitsView } from '@work/leave/contracts';

import { optionalNumber, optionalText } from '../shell/form-data';
import { DOCUMENT_RULES, documentLimitMinutes, type DocumentRule, type Unit } from './type-values';

/**
 * What the "Change" forms of the leave set-up screen send (owner ask, 6 Dec 2026: "leave type and
 * policies should be editable by admin or HR manager"). Caps are typed in the type's own unit, days
 * or hours, and sent in minutes; a cap left blank is removed. Notice and backdating are days.
 */

const MINUTES_PER = { days: 480, hours: 60 } as const;

export const CAP_FIELDS = ['perRequest', 'perYear', 'consecutive'] as const;
export type CapField = (typeof CAP_FIELDS)[number];

const LIMIT_OF: Readonly<Record<CapField, keyof PolicyLimitsView>> = {
  perRequest: 'maximumPerRequestMinutes',
  perYear: 'maximumPerYearMinutes',
  consecutive: 'maximumConsecutiveMinutes',
};

const wholeMinutes = (value: number, unit: Unit): number =>
  Math.max(0, Math.round(value * MINUTES_PER[unit]));

/** A cap as the form shows it, in the type's unit; blank when there is none. */
export const capShown = (
  limits: PolicyLimitsView | undefined,
  field: CapField,
  unit: Unit,
): string => {
  const minutes = limits?.[LIMIT_OF[field]];
  return minutes === undefined ? '' : String(minutes / MINUTES_PER[unit]);
};

/** The body of `PATCH /leave/policies/:id/limits` from the "Change limits" form. */
export const limitsFrom = (form: FormData, unit: Unit): Record<string, number | null> => {
  const body: Record<string, number | null> = {};
  for (const field of CAP_FIELDS) {
    const value = optionalNumber(form, field);
    body[LIMIT_OF[field]] = value === undefined ? null : wholeMinutes(value, unit);
  }
  for (const field of ['minimumNoticeDays', 'maximumBackdateDays'] as const) {
    const value = optionalNumber(form, field);
    if (value !== undefined) body[field] = Math.max(0, Math.round(value));
  }
  return body;
};

/** The document choice that matches a rule's limit, so the form opens on what is set now. */
export const documentRuleOf = (minutes: number | undefined, required: boolean): DocumentRule => {
  if (!required && minutes === undefined) return 'none';
  const match = DOCUMENT_RULES.find((rule) => documentLimitMinutes(rule) === (minutes ?? 0));
  return match ?? (required ? 'always' : 'none');
};

/** The document choice a form sent: an unknown value is "not needed". */
export const documentRuleFrom = (form: FormData): DocumentRule => {
  const value = optionalText(form, 'document');
  return DOCUMENT_RULES.find((rule) => rule === value) ?? 'none';
};
