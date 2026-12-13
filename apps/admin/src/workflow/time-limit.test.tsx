import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { pastTimeLimit, type WaitingItem } from '../home/waiting';
import { lateCount } from '../approvals/board';
import { translator } from '../shell/locale';
import type { Flow } from './flows';

/**
 * Each flow's step time limit (owner, 13 Dec 2026): what the form sends, what the opened flow
 * shows, and which waiting requests Approvals counts as past their time limit.
 */

const sent: { method: string; path: string; body: unknown }[] = [];

vi.mock('../shell/api-write', () => ({
  apiSend: (method: string, path: string, body?: unknown) => {
    sent.push({ method, path, body });
    return Promise.resolve({ kind: 'ok' });
  },
}));
vi.mock('../shell/form-result', () => ({
  finish: (_outcome: unknown, back: string, key: string) => Promise.resolve({ back, key }),
}));

const { setStepTimeLimit } = await import('./time-limit-actions');
const { TimeLimitSide, limitText } = await import('./time-limit');

const en = translator('en');
const TYPE = '01920000-0000-7000-8000-00000000c1a1';

const form = (entries: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  return data;
};

beforeEach(() => {
  sent.length = 0;
});

describe('setting a flow’s time limit', () => {
  it('sends whole hours, days as 24 hours each, and null to remove', async () => {
    await setStepTimeLimit(
      form({ subjectKind: 'claim_type', subjectId: TYPE, count: '2', unit: 'days', back: '/w' }),
    );
    await setStepTimeLimit(form({ subjectKind: 'leave_type', subjectId: TYPE, count: '36' }));
    await setStepTimeLimit(form({ subjectKind: 'nonsense', subjectId: TYPE, remove: '1' }));
    expect(sent).toEqual([
      { method: 'PUT', path: `/leave/step-time-limits/claim_type/${TYPE}`, body: { hours: 48 } },
      { method: 'PUT', path: `/leave/step-time-limits/leave_type/${TYPE}`, body: { hours: 36 } },
      { method: 'PUT', path: `/leave/step-time-limits/leave_type/${TYPE}`, body: { hours: null } },
    ]);
  });
});

describe('the opened flow’s time limit', () => {
  const flow: Flow = {
    key: 'claim-x',
    title: 'Fuel',
    area: 'claims',
    steps: ['Manager'],
    limitSubject: { kind: 'claim_type', id: TYPE },
    timeLimitHours: 48,
  };

  it('shows the limit, and the form only to whoever may set it', () => {
    const reader = renderToStaticMarkup(
      <TimeLimitSide t={en} back="/w" flow={flow} canSet={false} />,
    );
    expect(reader).toContain('2 days');
    expect(reader).not.toContain('<form');
    const hr = renderToStaticMarkup(<TimeLimitSide t={en} back="/w" flow={flow} canSet />);
    expect(hr).toContain(en('admin.flows.timeLimit.save'));
    expect(hr).toContain(en('admin.flows.timeLimit.remove'));
  });

  it('has nothing to show on a flow fixed by rule', () => {
    const fixed = { ...flow, limitSubject: undefined };
    expect(renderToStaticMarkup(<TimeLimitSide t={en} back="/w" flow={fixed} canSet />)).toBe('');
  });

  it('says hours when they are not whole days', () => {
    expect(limitText(en, 36)).toBe('36 hours');
    expect(limitText(en, 48)).toBe('2 days');
  });
});

describe('past time limit', () => {
  const item: WaitingItem = {
    id: 'claim:1',
    kind: 'hrClaim',
    title: 'Fuel',
    who: 'Sara',
    date: '2026-12-01',
    href: '/x',
    askedAt: '2026-12-10T08:00:00.000Z',
    stepNumber: 2,
    limitKey: `claim_type:${TYPE}`,
  };
  const limits = new Map([[`claim_type:${TYPE}`, 24]]);

  it('counts step n late after n times the limit from the request', () => {
    expect(pastTimeLimit(item, limits, new Date('2026-12-12T07:00:00Z'))).toBe(false);
    expect(pastTimeLimit(item, limits, new Date('2026-12-12T09:00:00Z'))).toBe(true);
    expect(pastTimeLimit(item, new Map(), new Date('2027-01-01T00:00:00Z'))).toBe(false);
  });

  it('adds leave and claims past their limit to Workflow’s overdue steps', () => {
    const now = new Date('2026-12-13T00:00:00Z');
    expect(lateCount([item], undefined, limits, now)).toBe(1);
    expect(lateCount([item], undefined, undefined, now)).toBeUndefined();
    expect(lateCount([item], { items: [], total: 0 }, undefined, now)).toBe(0);
  });
});
