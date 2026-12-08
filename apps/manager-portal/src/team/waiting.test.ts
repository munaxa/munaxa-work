import { describe, expect, it } from 'vitest';

import { translator } from '../shell/locale';
import type { ClaimView, LeaveRequestView } from './views';
import { waitingItems } from './waiting';

/**
 * The bell counts only what is the manager's to answer now (owner, 8 Dec 2026), the same rule as
 * the phone app's Team tab: leave on the manager's step, claims on the manager's step.
 */
const leave = (id: string, overrides: Partial<LeaveRequestView> = {}): LeaveRequestView =>
  ({
    leaveRequestId: id,
    employmentId: 'emp-1',
    leaveTypeId: 'annual',
    fromDate: '2026-12-14',
    toDate: '2026-12-16',
    totalMinutes: 1440,
    days: [],
    state: 'pending_approval',
    ...overrides,
  }) as unknown as LeaveRequestView;

const claim = (id: string, overrides: Partial<ClaimView> = {}): ClaimView =>
  ({
    claimId: id,
    employmentId: 'emp-2',
    typeName: { en: 'Overtime claim', ar: 'مطالبة عمل إضافي' },
    workDate: '2026-12-06',
    state: 'pending_approval',
    awaiting: 'line_manager',
    ...overrides,
  }) as unknown as ClaimView;

const sources = (requests: LeaveRequestView[], claims: ClaimView[]) => ({
  requests,
  claims,
  members: [
    { employmentId: 'emp-1', name: { en: 'Rania Saleh', ar: 'رانيا صالح' } },
    { employmentId: 'emp-2', name: { en: 'Yazan Odeh', ar: 'يزن عودة' } },
  ],
  types: [{ leaveTypeId: 'annual', name: { en: 'Annual leave', ar: 'إجازة سنوية' } }] as never,
  t: translator('en'),
  language: 'en' as const,
});

describe('what waits for the manager', () => {
  it('lists leave and claims on the manager’s own step, with names', () => {
    const items = waitingItems(sources([leave('l1')], [claim('c1')]));

    expect(items.map((item) => item.anchor)).toEqual(['leave-l1', 'claim-c1']);
    expect(items[0]?.name).toBe('Rania Saleh');
    expect(items[0]?.detail).toContain('Annual leave');
    expect(items[1]?.name).toBe('Yazan Odeh');
    expect(items[1]?.detail).toContain('Overtime claim');
  });

  it('leaves out what is with HR or the doctor, and what is decided', () => {
    const items = waitingItems(
      sources(
        [
          leave('hr', { awaiting: 'hr' }),
          leave('doctor', { awaiting: 'company_doctor' }),
          leave('done', { state: 'approved' }),
          leave('mine', { awaiting: 'line_manager' }),
        ],
        [claim('hr', { awaiting: 'hr' }), claim('done', { state: 'approved' })],
      ),
    );

    expect(items.map((item) => item.anchor)).toEqual(['leave-mine']);
  });

  it('puts the soonest leave first', () => {
    const items = waitingItems(
      sources(
        [leave('late', { fromDate: '2026-12-20' }), leave('soon', { fromDate: '2026-12-10' })],
        [],
      ),
    );

    expect(items.map((item) => item.anchor)).toEqual(['leave-soon', 'leave-late']);
  });
});
