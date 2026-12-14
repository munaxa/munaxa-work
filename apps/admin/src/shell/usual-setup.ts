import type { LeaveTypeView } from '@work/leave/contracts';

import type { ClaimTypeView } from '../leave/claim-values';

import { addMissingUsualLeaveTypes } from '../leave/type-actions';
import { missingUsualTypes, USUAL_LEAVE_TYPES } from '../leave/usual-leave-types';
import { apiRead } from './api-request';
import { apiSend } from './api-write';
import { holds, type SessionProfile } from './session-profile';

/**
 * A new company starts with the usual leave types and the usual overtime and expense types (owner,
 * 14 Dec 2026: "keep the predefined leave types into production", "keep predefined approval
 * roles"): the same ones, with the same manager then HR steps, that the "Add the usual" buttons
 * make, so nobody has to find those buttons first.
 *
 * They are made the first time somebody who may set leave up opens the website, while the company
 * has only usual types (none at all, or a first try that stopped half way): the missing usual ones
 * are added. A company with a type of its own is left exactly as it is, and a deleted usual type
 * (kept, retired) is not made again. Each company is looked at once per server process, and again
 * when a read or a write did not go through, so a company that is already set up costs two reads
 * after a restart and nothing after that.
 */

const USUAL_CODES = new Set(USUAL_LEAVE_TYPES.map((one) => one.code));

const OK = { kind: 'ok' } as const;

/** Still only the usual types, with some missing: a new company, or one whose first try stopped. */
const leaveTypesToAdd = (types: readonly LeaveTypeView[]): boolean =>
  types.every((one) => USUAL_CODES.has(one.code)) && missingUsualTypes(types).length > 0;

const LOOKED_AT = new Set<string>();

const SETS_UP_LEAVE = ['leave.policy.manage', 'leave.policy.publish'] as const;

interface Items<TItem> {
  readonly items: readonly TItem[];
}

export const ensureUsualSetup = async (profile: SessionProfile): Promise<void> => {
  if (LOOKED_AT.has(profile.tenantId)) return;
  if (!SETS_UP_LEAVE.every((grant) => holds(profile, grant))) return;
  LOOKED_AT.add(profile.tenantId);

  const types = await apiRead<Items<LeaveTypeView>>('/leave/types');
  const claims = await apiRead<readonly ClaimTypeView[]>('/leave/claim-types');
  // Not read (the service is down): look again next time rather than decide on nothing.
  if (types === undefined || claims === undefined) {
    LOOKED_AT.delete(profile.tenantId);
    return;
  }
  const leave = leaveTypesToAdd(types.items) ? await addMissingUsualLeaveTypes() : OK;
  const claim = claims.length === 0 ? await apiSend('POST', '/leave/claim-types/usual', {}) : OK;
  // Not made (refused or the service went down part way): try again on the next visit.
  if (leave.kind !== 'ok' || claim.kind !== 'ok') LOOKED_AT.delete(profile.tenantId);
};
