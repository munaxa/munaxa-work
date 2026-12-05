/**
 * Section of load-mobile-test.mjs: the usual leave types (owner ask, 5 Dec 2026), made exactly as
 * the admin's "Add the usual leave types" button makes them (apps/admin/src/leave/type-actions.ts):
 * the type, its rule with approval steps, both published, and the rule applied to the whole company
 * from today, as HR (the loader). A type already there by code or English name is left alone, so a
 * second run adds nothing.
 */
import { V1, idOf } from './load-mobile-test-support.mjs';
import { USUAL_LEAVE_TYPES } from './usual-leave-types.mjs';
import { itemsOf } from './work-client.mjs';

const sameName = (value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** The usual types not already there, by code or English name (as missingUsualTypes does). */
export const missingUsualTypes = (existing) => {
  const codes = new Set(existing.map((one) => one.code));
  const names = new Set(existing.map((one) => sameName(one.name?.en)));
  return USUAL_LEAVE_TYPES.filter((usual) => !codes.has(usual.code) && !names.has(sameName(usual.name.en)));
};

/** The rule body the admin form sends for one usual type. */
export const ruleOf = (usual, leaveTypeId, today) => ({
  leaveTypeId,
  code: `${usual.code}-rule`.slice(0, 64),
  name: usual.name,
  effectiveFrom: today,
  approvalSteps: usual.steps,
  limits: {
    halfDayPermitted: usual.unit === 'days',
    hourlyPermitted: usual.unit === 'hours',
    ...usual.limits,
    ...(usual.documentBeyondMinutes === undefined ? {} : { attachmentRequiredBeyondMinutes: usual.documentBeyondMinutes }),
  },
});

export const leaveTypeSections = async (ctx) => {
  const { section, loader, log } = ctx;
  await section('leave-types', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const missing = missingUsualTypes(itemsOf(await loader.get(`${V1}/leave/types`)));
    const made = [];
    for (const usual of missing) {
      const type = await loader.post(`${V1}/leave/types`, {
        code: usual.code,
        name: usual.name,
        unit: usual.unit,
        paidTreatmentCode: usual.paid ? 'paid' : 'unpaid',
        accrues: usual.unit === 'days',
        requiresAttachment: usual.documentBeyondMinutes !== undefined,
      });
      const leaveTypeId = idOf(type, 'leaveTypeId');
      await loader.post(`${V1}/leave/types/${leaveTypeId}/publication`, { expectedVersion: 1 });
      const rule = await loader.post(`${V1}/leave/policies`, ruleOf(usual, leaveTypeId, today));
      const leavePolicyId = idOf(rule, 'leavePolicyId');
      await loader.post(`${V1}/leave/policies/${leavePolicyId}/publication`, { expectedVersion: 1 });
      await loader.post(`${V1}/leave/policies/${leavePolicyId}/assignments`, { scope: 'tenant', effectiveFrom: today });
      made.push(usual.code);
      log(`leave type ${usual.code} made and applied to the company`);
    }
    return { made, alreadyThere: USUAL_LEAVE_TYPES.length - missing.length };
  });
};
