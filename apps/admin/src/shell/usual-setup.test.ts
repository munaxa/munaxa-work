import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A new company gets the usual leave, overtime and expense types on its first visit (owner, 14 Dec
 * 2026), and a company that has any is left exactly as it is.
 */

const sent: { method: string; path: string }[] = [];
const reads = new Map<string, unknown>();
const answer = { kind: 'ok' };

vi.mock('./api-write', () => ({
  apiSend: (method: string, path: string) => {
    sent.push({ method, path });
    return Promise.resolve({ kind: answer.kind, value: { leaveTypeId: 't', leavePolicyId: 'p' } });
  },
}));
vi.mock('./api-request', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  apiRead: (path: string) => Promise.resolve(reads.get(path)),
}));

const { ensureUsualSetup } = await import('./usual-setup');

const SETS_UP = ['leave.policy.manage', 'leave.policy.publish'];

let next = 0;
const company = (grants: readonly string[] = SETS_UP) => {
  next += 1;
  return { tenantId: `tenant-${String(next)}`, membershipId: 'm', grants };
};

beforeEach(() => {
  sent.length = 0;
  reads.clear();
  answer.kind = 'ok';
});

describe('the usual setup of a new company', () => {
  it('makes the usual leave types and the usual claim types for a company with none', async () => {
    reads.set('/leave/types', { items: [] });
    reads.set('/leave/claim-types', []);
    await ensureUsualSetup(company());
    expect(sent.filter((one) => one.path === '/leave/types').length).toBeGreaterThan(10);
    expect(sent).toContainEqual({ method: 'POST', path: '/leave/claim-types/usual' });
  });

  it('leaves a company that has any leave or claim type as it is', async () => {
    reads.set('/leave/types', {
      items: [{ leaveTypeId: 'x', code: 'own', name: { en: 'Own' }, status: 'superseded' }],
    });
    reads.set('/leave/claim-types', [{ claimTypeId: 'c' }]);
    await ensureUsualSetup(company());
    expect(sent).toEqual([]);
  });

  it('finishes a first try that stopped half way: only usual types, some missing (L-2)', async () => {
    reads.set('/leave/types', {
      items: [
        { leaveTypeId: 'a', code: 'annual', name: { en: 'Annual leave' }, status: 'published' },
      ],
    });
    reads.set('/leave/claim-types', [{ claimTypeId: 'c' }]);
    await ensureUsualSetup(company());
    const made = sent.filter((one) => one.path === '/leave/types').length;
    expect(made).toBeGreaterThan(5);
  });

  it('tries again on the next visit when making them was refused (L-2)', async () => {
    const one = company();
    reads.set('/leave/types', { items: [] });
    reads.set('/leave/claim-types', []);
    answer.kind = 'refused';
    await ensureUsualSetup(one);
    expect(sent.length).toBeGreaterThan(0);
    sent.length = 0;
    answer.kind = 'ok';
    await ensureUsualSetup(one);
    expect(sent.length).toBeGreaterThan(0);
  });

  it('does nothing for somebody who may not set leave up', async () => {
    reads.set('/leave/types', { items: [] });
    reads.set('/leave/claim-types', []);
    await ensureUsualSetup(company(['leave.read']));
    expect(sent).toEqual([]);
  });

  it('looks at a company once, and again only when it could not read it', async () => {
    const one = company();
    await ensureUsualSetup(one);
    expect(sent).toEqual([]);
    reads.set('/leave/types', { items: [] });
    reads.set('/leave/claim-types', []);
    await ensureUsualSetup(one);
    expect(sent.length).toBeGreaterThan(0);
    sent.length = 0;
    await ensureUsualSetup(one);
    expect(sent).toEqual([]);
  });
});
