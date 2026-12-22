'use server';

import type { EstablishmentView } from '@work/organization/contracts';

import { apiSend } from '../shell/api-write';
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
 * The two changes the Company structure side panel makes (owner, 13 Dec 2026): rename a unit, and
 * budget a position in it. Each is the Organization API's own operation behind its own permission
 * (`organization.unit.manage`, `organization.establishment.manage`, and
 * `organization.establishment.approve` when the person also approves the budget); the API decides.
 */

/** A unit's name, in both languages. The unit keeps its history. */
export const renameUnit = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/organization/units/${segment(form, 'unitId')}/name`, {
      name: bilingual(form, 'name'),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    'admin.org.renamed',
  );

/**
 * A position's title, grade and job description (owner 22 Dec 2026: the description is pasted once
 * on the position and every holder's Job tab shows it). A description left blank is kept as it is.
 */
export const revisePosition = async (form: FormData): Promise<void> =>
  finish(
    await apiSend(
      'PATCH',
      `/organization/positions/${segment(form, 'positionId')}`,
      defined({
        title: bilingual(form, 'title'),
        grade: optionalText(form, 'grade'),
        family: optionalText(form, 'family'),
        description: optionalBilingual(form, 'description'),
        expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
      }),
    ),
    backOf(form),
    'admin.org.positionChanged',
  );

/** How many of one position a unit may have, approved at once when the person may approve. */
export const budgetPosition = async (form: FormData): Promise<void> => {
  const set = await apiSend<EstablishmentView>('POST', '/organization/establishment', {
    positionId: text(form, 'positionId'),
    unitId: text(form, 'unitId'),
    budgetedHeadcount: optionalNumber(form, 'budgetedHeadcount') ?? 1,
    effectiveFrom: text(form, 'effectiveFrom'),
  });
  if (set.kind !== 'ok' || set.value === undefined || !flag(form, 'approve')) {
    return finish(set, backOf(form), 'admin.org.positionBudgeted');
  }
  return finish(
    await apiSend(
      'PATCH',
      `/organization/establishment/${encodeURIComponent(set.value.id)}/approve`,
      { expectedVersion: set.value.version },
    ),
    backOf(form),
    'admin.org.positionBudgeted',
  );
};

/**
 * Delete in Settings > Company structure (owner, 14 Dec 2026). Organization never erases: a
 * department is closed, a position or a level retired and a legal entity closed, from now. The page
 * offers it only when nothing uses the item any more; the API checks the permission.
 */
const endNow = (): string => new Date().toISOString();

export const deleteUnit = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/organization/units/${segment(form, 'unitId')}/status`, {
      status: 'closed',
      effectiveAt: endNow(),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    'admin.org.deleted.unit',
  );

export const deletePosition = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/organization/positions/${segment(form, 'positionId')}/retire`, {
      effectiveTo: endNow(),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    'admin.org.deleted.position',
  );

export const deleteLevel = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/organization/unit-types/${segment(form, 'unitTypeId')}/retire`, {
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    'admin.org.deleted.level',
  );

export const deleteLegalEntity = async (form: FormData): Promise<void> =>
  finish(
    await apiSend('PATCH', `/organization/legal-entities/${segment(form, 'legalEntityId')}/close`, {
      effectiveTo: endNow(),
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
    }),
    backOf(form),
    'admin.org.deleted.entity',
  );
