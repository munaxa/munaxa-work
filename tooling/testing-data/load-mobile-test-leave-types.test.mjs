import assert from 'node:assert/strict';
import { test } from 'node:test';

import { leaveTypeSections, missingUsualTypes, ruleOf } from './load-mobile-test-leave-types.mjs';
import { USUAL_LEAVE_TYPES } from './usual-leave-types.mjs';

test('a type already there by code or English name is skipped', () => {
  const missing = missingUsualTypes([
    { code: 'demo-annual', name: { en: 'Annual  leave' } },
    { code: 'sick', name: { en: 'Anything' } },
  ]);
  assert.equal(missing.length, USUAL_LEAVE_TYPES.length - 2);
  assert.ok(!missing.some((one) => one.code === 'annual' || one.code === 'sick'));
});

test('the rule carries the steps, the hourly switch and the document limit', () => {
  const sick = USUAL_LEAVE_TYPES.find((one) => one.code === 'sick');
  const rule = ruleOf(sick, 't-1', '2026-12-06');
  assert.deepEqual(rule.approvalSteps, ['company_doctor', 'line_manager', 'hr']);
  assert.equal(rule.limits.attachmentRequiredBeyondMinutes, 480);
  assert.equal(rule.limits.halfDayPermitted, true);
  const hourly = ruleOf(USUAL_LEAVE_TYPES.find((one) => one.unit === 'hours'), 't-2', '2026-12-06');
  assert.equal(hourly.limits.hourlyPermitted, true);
  assert.equal('attachmentRequiredBeyondMinutes' in hourly.limits, false);
});

test('makes, publishes and applies each missing type, then nothing on a second run', async () => {
  const types = [];
  const calls = [];
  const loader = {
    get: async () => ({ items: types }),
    post: async (path, body) => {
      calls.push(path);
      if (path.endsWith('/leave/types')) {
        types.push({ code: body.code, name: body.name });
        return { leaveTypeId: `t-${body.code}` };
      }
      if (path.endsWith('/leave/policies')) return { leavePolicyId: `p-${body.leaveTypeId}` };
      return {};
    },
  };
  const results = {};
  const section = async (name, work) => {
    results[name] = await work();
  };
  await leaveTypeSections({ section, loader, log: () => {} });
  assert.equal(results['leave-types'].made.length, USUAL_LEAVE_TYPES.length);
  assert.equal(calls.length, USUAL_LEAVE_TYPES.length * 5);
  assert.ok(calls.includes('/api/v1/leave/policies/p-t-annual/assignments'));
  await leaveTypeSections({ section, loader, log: () => {} });
  assert.deepEqual(results['leave-types'].made, []);
});
