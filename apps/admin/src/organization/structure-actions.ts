'use server';

import type { EstablishmentView } from '@work/organization/contracts';

import { apiSend } from '../shell/api-write';
import { backOf, bilingual, flag, optionalNumber, segment, text } from '../shell/form-data';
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
