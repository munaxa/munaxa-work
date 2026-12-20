'use server';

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
import { leaveCode } from './codes';
import { claimStepsFrom } from './claim-values';

/**
 * Overtime and reimbursement claims on the admin screens (owner ask, 2 Dec 2026; ADR-0087): the HR
 * officer's decision on the HR step, and the claim types HR names and routes. Approval only, as the
 * owner chose: nothing here pays anything. Leave decides every step as the signed-in person.
 */

export const decideClaim = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'POST',
    `/leave/claims/${segment(form, 'claimId')}/decision`,
    defined({
      decision: text(form, 'decision') === 'rejected' ? 'rejected' : 'approved',
      expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
      comment: optionalText(form, 'comment'),
    }),
  );
  return finish(outcome, backOf(form), 'admin.result.claimDecided');
};

export const defineClaimType = async (form: FormData): Promise<void> => {
  const asked = text(form, 'kind');
  const kind = asked === 'expense' || asked === 'remote_work' ? asked : 'overtime';
  const code = leaveCode(text(form, 'code') || text(form, 'name.en')).slice(0, 40);
  const outcome = await apiSend('POST', '/leave/claim-types', {
    kind,
    code: code.length >= 2 ? code : `${kind}-${String(Date.now())}`,
    name: bilingual(form, 'name'),
    approvalSteps: claimStepsFrom(form),
    attachmentRequired: flag(form, 'attachmentRequired'),
  });
  return finish(outcome, backOf(form), 'admin.result.claimTypeAdded');
};

export const changeClaimType = async (form: FormData): Promise<void> => {
  const name = optionalBilingual(form, 'name');
  const outcome = await apiSend('PATCH', `/leave/claim-types/${segment(form, 'claimTypeId')}`, {
    ...(name === undefined ? {} : { name }),
    approvalSteps: claimStepsFrom(form),
    attachmentRequired: flag(form, 'attachmentRequired'),
    active: flag(form, 'active'),
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return finish(outcome, backOf(form), 'admin.result.claimTypeChanged');
};

export const addUsualClaimTypes = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('POST', '/leave/claim-types/usual', {});
  return finish(outcome, backOf(form), 'admin.result.claimTypesAdded');
};

/**
 * "Delete" on a claim type, and "Bring back" on a deleted one (owner, 14 Dec 2026): the type is
 * switched off or on again. Claims already made with it stay as they are.
 */
export const setClaimTypeActive = async (form: FormData): Promise<void> => {
  const active = flag(form, 'active');
  const outcome = await apiSend('PATCH', `/leave/claim-types/${segment(form, 'claimTypeId')}`, {
    active,
    expectedVersion: optionalNumber(form, 'expectedVersion') ?? 0,
  });
  return finish(
    outcome,
    backOf(form),
    active ? 'admin.result.claimTypeBack' : 'admin.result.claimTypeDeleted',
  );
};
