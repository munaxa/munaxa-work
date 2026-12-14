import type { Transaction } from '@work/kernel';

import type { WorkflowInstanceState } from '../domain/instance.js';
import { instanceColumns, instanceState, type InstanceRow } from './workflow-record-rows.js';

/**
 * Several approvals in one round trip, for a page of the approval queue (2026-12-13 speed audit):
 * the queue used to read each step's approval on its own. Same tenant and deletion rule as
 * `PostgresInstanceRepository.byId`; an id this tenant cannot see is simply absent.
 */
export const instancesByIds = async (
  transaction: Transaction,
  ids: readonly string[],
): Promise<WorkflowInstanceState[]> => {
  if (ids.length === 0) return [];

  const rows = await transaction.execute<InstanceRow>(
    `select ${instanceColumns('i')} from workflow_instance i
       where i.id = any($1::uuid[]) and i.tenant_id = $2 and i.deleted_at is null`,
    [[...new Set(ids)], transaction.tenantId],
  );

  return rows.map(instanceState);
};
