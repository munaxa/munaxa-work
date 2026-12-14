import type { LeaveTypeView } from '@work/leave/contracts';

import type { ClaimTypeView } from '../leave/claim-values';

import { addMissingUsualLeaveTypes } from '../leave/type-actions';
import { apiRead } from './api-request';
import { apiSend } from './api-write';
import { holds, type SessionProfile } from './session-profile';

/**
 * A new company starts with the usual leave types and the usual overtime and expense types (owner,
 * 14 Dec 2026: "keep the predefined leave types into production", "keep predefined approval
 * roles"): the same ones, with the same manager then HR steps, that the "Add the usual" buttons
 * make, so nobody has to find those buttons first.
 *
 * They are made the first time somebody who may set leave up opens the website, and only when the
 * company has none at all: a company that has any, or deleted some (a deleted type is kept,
 * retired), is left exactly as it is. Each company is looked at once per server process, so a
 * company that is already set up costs two reads after a restart and nothing after that.
 */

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
  if (types.items.length === 0) await addMissingUsualLeaveTypes();
  if (claims.length === 0) await apiSend('POST', '/leave/claim-types/usual', {});
};
