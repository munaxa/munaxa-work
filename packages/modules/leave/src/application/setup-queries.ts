import type { Query, QueryHandler } from '@work/kernel';

import {
  listPoliciesHandler,
  listTypesHandler,
  type PoliciesView,
  type TypesView,
} from './definition-queries.js';
import { LeavePermissions } from './leave-permissions.js';
import type { LeaveDependencies } from './leave-dependencies.js';

/**
 * The leave types and rules for the person who sets them up (owner decision, 6 Dec 2026: the
 * organisation admin and the HR manager change leave types and rules). The same lists as
 * `leave.types` and `leave.policies`, behind `leave.policy.manage` instead of `leave.read`, so the
 * organisation admin can see what they change without being able to read anybody's leave.
 */

export interface ReadSetupTypes extends Query {
  readonly queryName: 'leave.setup-types';
}

export interface ReadSetupPolicies extends Query {
  readonly queryName: 'leave.setup-policies';
}

export const readSetupTypesHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadSetupTypes, TypesView> => ({
  queryName: 'leave.setup-types',
  permission: LeavePermissions.policyManage,

  handle: () => listTypesHandler(dependencies).handle({ queryName: 'leave.types' }),
});

export const readSetupPoliciesHandler = (
  dependencies: LeaveDependencies,
): QueryHandler<ReadSetupPolicies, PoliciesView> => ({
  queryName: 'leave.setup-policies',
  permission: LeavePermissions.policyManage,

  handle: () => listPoliciesHandler(dependencies).handle({ queryName: 'leave.policies' }),
});
