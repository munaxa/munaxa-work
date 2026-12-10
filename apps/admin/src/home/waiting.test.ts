import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadWaiting } from './waiting';

/**
 * "Needs your decision" and the Approvals counts (owner test 10 Dec 2026: his waiting leave did not
 * show, and every count was zero): leave and claims that wait on the reader are counted beside the
 * workflow approvals.
 */

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const profile = (grants: readonly string[]) => ({ tenantId: 't', membershipId: 'm', grants });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('what is waiting for the reader', () => {
  it('adds HR leave, HR claims and team leave to the workflow approvals', async () => {
    vi.stubGlobal('fetch', (input: string) => {
      if (input.includes('/workflow/approvals/pending'))
        return Promise.resolve(
          json({
            items: [
              {
                stepId: 's1',
                instanceId: 'i1',
                definitionCode: 'requisition',
                startedOn: '2026-12-08T09:00:00Z',
              },
            ],
            total: 4,
          }),
        );
      if (input.endsWith('/leave/approval-steps/hr/requests'))
        return Promise.resolve(
          json({
            items: [
              {
                request: { leaveRequestId: 'r1', fromDate: '2026-12-12' },
                leaveTypeName: { en: 'Sick leave', ar: 'إجازة مرضية' },
                employee: { name: { en: 'Reem', ar: 'ريم' }, employmentNumber: 'EMP-1' },
              },
            ],
          }),
        );
      if (input.endsWith('/leave/claims'))
        return Promise.resolve(
          json([
            {
              claimId: 'c1',
              state: 'pending_approval',
              awaiting: 'hr',
              employmentId: 'e1',
              workDate: '2026-12-09',
              typeName: { en: 'Travel' },
            },
            {
              claimId: 'c2',
              state: 'approved',
              awaiting: 'hr',
              employmentId: 'e1',
              workDate: '2026-12-01',
            },
          ]),
        );
      if (input.endsWith('/my-team/leave/requests'))
        return Promise.resolve(
          json({
            items: [
              {
                leaveRequestId: 'r1',
                state: 'pending_approval',
                employmentId: 'e1',
                leaveTypeId: 'l',
                fromDate: '2026-12-12',
              },
              {
                leaveRequestId: 'r2',
                state: 'pending_approval',
                awaiting: 'line_manager',
                employmentId: 'e2',
                leaveTypeId: 'l',
                fromDate: '2026-12-10',
              },
            ],
          }),
        );
      return Promise.resolve(new Response('', { status: 404 }));
    });

    const waiting = await loadWaiting(
      profile(['workflow.approval.read-own', 'leave.approve', 'leave.read', 'leave.read-team']),
      'en',
    );

    expect(waiting).toBeDefined();
    const kinds = waiting?.items.map((item) => `${item.kind}:${item.id}`) ?? [];
    // The same leave request in two queues is shown once.
    expect(kinds.filter((kind) => kind.endsWith('leave:r1'))).toHaveLength(1);
    expect(kinds).toContain('hrClaim:claim:c1');
    expect(kinds).toContain('teamLeave:leave:r2');
    expect(kinds).not.toContain('hrClaim:claim:c2');
    // Leave and claims items, plus the workflow's own total (4), not just the one row it returned.
    expect(waiting?.total).toBe(3 + 4);
    expect(waiting?.items.find((item) => item.id === 'leave:r1')?.who).toBe('Reem');
  });

  it('asks for nothing the reader may not decide', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (input: string) => {
      asked.push(input);
      return Promise.resolve(new Response('', { status: 404 }));
    });

    await loadWaiting(profile([]), 'en');

    expect(asked.filter((path) => !path.endsWith('/session/me'))).toEqual([]);
  });
});
