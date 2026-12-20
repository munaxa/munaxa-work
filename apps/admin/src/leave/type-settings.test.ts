import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Settings › Leave "Change" panel (owner, 20 Dec 2026): one Save sends each part the panel showed,
 * in turn, and every write to the rule carries the version the write before it left.
 */

const sent: { method: string; path: string; body: Record<string, unknown> }[] = [];
let refuseAt: number | undefined;

vi.mock('../shell/api-write', () => ({
  apiSend: (method: string, path: string, body: Record<string, unknown>) => {
    sent.push({ method, path, body });
    return Promise.resolve(
      sent.length === refuseAt
        ? { kind: 'failed', status: 409 }
        : { kind: 'ok', value: { version: Number(body['expectedVersion']) + 1 } },
    );
  },
}));
vi.mock('../shell/form-result', () => ({
  finish: (outcome: unknown) => Promise.resolve(outcome),
}));

const { saveLeaveTypeSettings } = await import('./type-settings-actions');

const TYPE = '01920000-0000-7000-8000-00000000a001';
const RULE = '01920000-0000-7000-8000-00000000b001';

const panel = (parts: readonly string[]): FormData => {
  const data = new FormData();
  const fields: Record<string, string> = {
    back: '/leave/setup',
    leaveTypeId: TYPE,
    typeVersion: '3',
    leavePolicyId: RULE,
    ruleVersion: '7',
    unit: 'days',
    'name.en': 'Annual leave',
    'name.ar': 'إجازة سنوية',
    document: 'after2',
    fromYears0: '0',
    days0: '14',
    fromYears1: '5',
    days1: '21',
    carryOverMethod: 'none',
    minimumNoticeDays: '3',
    maximumBackdateDays: '7',
    perRequest: '14',
    step1: 'line_manager',
    step2: 'hr',
  };
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  for (const part of parts) data.append('part', part);
  return data;
};

beforeEach(() => {
  sent.length = 0;
  refuseAt = undefined;
});

describe('saving a leave type from its side panel', () => {
  it('sends the type, then days, rules and approvers with the rule version moving on', async () => {
    await saveLeaveTypeSettings(panel(['type', 'days', 'rules', 'steps']));
    expect(sent.map((one) => `${one.method} ${one.path}`)).toEqual([
      `PATCH /leave/types/${TYPE}`,
      `PATCH /leave/policies/${RULE}/yearly-days`,
      `PATCH /leave/policies/${RULE}/limits`,
      `POST /leave/policies/${RULE}/approval-steps`,
    ]);
    expect(sent.map((one) => one.body['expectedVersion'])).toEqual([3, 7, 8, 9]);
    expect(sent[1]?.body['bands']).toEqual([
      { fromYears: 0, minutes: 14 * 480 },
      { fromYears: 5, minutes: 21 * 480 },
    ]);
    expect(sent[2]?.body).toMatchObject({
      minimumNoticeDays: 3,
      maximumPerRequestMinutes: 14 * 480,
      attachmentRequiredBeyondMinutes: 2 * 480,
    });
  });

  it('sends only the parts shown, and stops at the first refusal', async () => {
    await saveLeaveTypeSettings(panel(['steps']));
    expect(sent.map((one) => one.path)).toEqual([`/leave/policies/${RULE}/approval-steps`]);
    expect(sent[0]?.body['expectedVersion']).toBe(7);

    sent.length = 0;
    refuseAt = 2;
    const outcome = await saveLeaveTypeSettings(panel(['type', 'days', 'rules']));
    expect(sent).toHaveLength(2);
    expect(outcome).toEqual({ kind: 'failed', status: 409 });
  });
});
