'use server';

import { apiSend } from '../shell/api-write';
import {
  backOf,
  bilingual,
  defined,
  flag,
  many,
  optionalBilingual,
  optionalNumber,
  optionalText,
  segment,
  text,
} from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * Setting up a company's structure from the Organization screens (C-2).
 *
 * The company's defaults, its levels (company, branch, department…), its units and where each sits,
 * its legal registration, and its positions. Each is the API's own operation behind its own
 * permission (`organization.tenant-settings.manage`, `organization.unit-type.manage`,
 * `organization.unit.manage`, `organization.hierarchy.manage`, `organization.legal-entity.manage`,
 * `organization.position.manage`); the API validates and decides.
 */

/** The company's own defaults: language, calendar, time zone, numerals, invitation validity. */
export const saveTenantSettings = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'PUT',
    '/organization/tenant-settings',
    defined({
      language: text(form, 'language'),
      calendar: text(form, 'calendar'),
      timeZone: text(form, 'timeZone'),
      numerals: text(form, 'numerals'),
      invitationValidityDays: optionalNumber(form, 'invitationValidityDays') ?? 0,
      defaultPortals: many(form, 'defaultPortals'),
      expectedVersion: optionalNumber(form, 'expectedVersion'),
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.settingsSaved');
};

/** A level of the company's hierarchy, such as "Department". */
export const defineUnitType = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/organization/unit-types', {
    code: text(form, 'code'),
    name: bilingual(form, 'name'),
    ordinal: optionalNumber(form, 'ordinal') ?? 1,
    allowedAtRoot: flag(form, 'allowedAtRoot'),
    carriesLegalEntity: flag(form, 'carriesLegalEntity'),
  });
  return finish(outcome, backOf(form), 'admin.result.unitTypeDefined');
};

/**
 * A unit, placed in the structure in the same step.
 *
 * The API separates creating a unit from placing it, because a unit can move. Here both happen
 * together, since a new department always belongs somewhere; with no parent chosen the unit is the
 * top of the structure.
 */
export const createUnit = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const effectiveFrom = text(form, 'effectiveFrom');
  const created = await apiSend<{ readonly unitId?: string }>('POST', '/organization/units', {
    unitTypeId: text(form, 'unitTypeId'),
    code: text(form, 'code'),
    name: bilingual(form, 'name'),
    effectiveFrom,
  });
  const unitId = created.kind === 'ok' ? created.value?.unitId : undefined;
  if (created.kind !== 'ok' || unitId === undefined) {
    return finish(created, back, 'admin.result.unitCreated');
  }
  const placed = await apiSend(
    'POST',
    `/organization/units/${encodeURIComponent(unitId)}/placement`,
    defined({ parentUnitId: optionalText(form, 'parentUnitId'), effectiveFrom }),
  );
  return finish(placed.kind === 'ok' ? created : placed, back, 'admin.result.unitCreated');
};

/** The company's legal registration, held on the unit that carries it. */
export const registerLegalEntity = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/organization/units/${segment(form, 'unitId')}/legal-entity`,
    defined({
      countryCode: text(form, 'countryCode').toUpperCase(),
      registeredName: bilingual(form, 'registeredName'),
      registrationNumber: text(form, 'registrationNumber'),
      taxIdentifier: optionalText(form, 'taxIdentifier'),
      currencyCode: text(form, 'currencyCode').toUpperCase(),
      effectiveFrom: text(form, 'effectiveFrom'),
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.legalEntityRegistered');
};

/**
 * Lets a level (usually "Company") hold a legal registration, so a single-company customer can
 * register the company itself (owner test 20 Dec 2026). Same right as defining levels.
 */
export const allowLegalRegistration = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'PATCH',
    `/organization/unit-types/${segment(form, 'unitTypeId')}/legal-registration`,
    { expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0 },
  );
  return finish(outcome, backOf(form), 'admin.result.legalRegistrationAllowed');
};

/** A reusable role in the catalogue, such as "Driver". Not a person. */
export const definePosition = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    '/organization/positions',
    defined({
      code: text(form, 'code'),
      title: bilingual(form, 'title'),
      family: optionalText(form, 'family'),
      grade: optionalText(form, 'grade'),
      description: optionalBilingual(form, 'description'),
      effectiveFrom: text(form, 'effectiveFrom'),
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.positionDefined');
};
