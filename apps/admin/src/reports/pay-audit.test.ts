import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiOutcome } from '../shell/api-request';
import { translator } from '../shell/locale';
import type { ReportRequest } from './request';

/** The pay audit trail (payroll item B9): who changed pay and who decided each payroll run. */

const answers = new Map<string, unknown>();
const refused = new Set<string>();
const APPROVER = 'user:0193aaaa-0000-7000-8000-000000000001';
const PREPARER = 'user:0193aaaa-0000-7000-8000-000000000002';

vi.mock('../shell/api-request', () => ({
  apiOutcome: (path: string): Promise<ApiOutcome<unknown>> => {
    const bare = path.replace(/[?&]page=\d+&size=\d+$/u, '').replace(/\?asOf=[\d-]+$/u, '');
    if (refused.has(bare)) return Promise.resolve({ kind: 'forbidden' });
    return Promise.resolve(
      answers.has(bare) ? { kind: 'ok', value: answers.get(bare) } : { kind: 'missing' },
    );
  },
  apiRead: (path: string): Promise<unknown> =>
    Promise.resolve(
      path.startsWith('/identity/user-jobs')
        ? [
            { workforceUserId: APPROVER.slice(5), employmentId: 'e2' },
            { workforceUserId: PREPARER.slice(5), displayName: { en: 'Payroll admin' } },
          ]
        : undefined,
    ),
}));

const { payAudit } = await import('./pay-audit-report');

const employment = (id: string, number: string) => ({
  employmentId: id,
  personId: `p-${id}`,
  employmentNumber: number,
  status: 'active',
  employmentTypeCode: 'full_time',
  startDate: '2020-01-01',
  originalHireDate: '2020-01-01',
});

const request: ReportRequest = {
  language: 'en',
  t: translator('en'),
  from: '2026-11-01',
  to: '2026-11-30',
  today: '2026-12-08',
};

beforeEach(() => {
  answers.clear();
  refused.clear();
  answers.set('/employments', { items: [employment('e1', 'EMP-1'), employment('e2', 'EMP-2')] });
  answers.set('/compensation/adjustments', {
    items: [
      {
        adjustmentId: 'a1',
        employmentId: 'e1',
        adjustmentType: 'increase',
        effectiveFrom: '2026-12-01',
        requestedBy: PREPARER,
        recordedAt: '2026-11-20T10:00:00Z',
        approvalState: 'approved',
      },
      {
        adjustmentId: 'a0',
        employmentId: 'e1',
        adjustmentType: 'increase',
        effectiveFrom: '2026-10-01',
        requestedBy: PREPARER,
        recordedAt: '2026-09-20T10:00:00Z',
        approvalState: 'approved',
      },
    ],
  });
  answers.set('/compensation/approvals/adjustment/a1', {
    steps: [{ decision: 'approved', decidedBy: APPROVER, decidedAt: '2026-11-21T08:00:00Z' }],
  });
  answers.set('/payroll/periods', {
    items: [
      {
        payrollPeriodId: 'p-nov',
        code: '2026-11',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
      },
    ],
  });
  answers.set('/payroll/runs', {
    items: [
      {
        payrollRunId: 'r1',
        payrollPeriodId: 'p-nov',
        runSequence: 1,
        runKind: 'regular',
        status: 'finalized',
        resultCount: 2,
        calculatedBy: PREPARER,
        calculatedAt: '2026-11-25T09:00:00Z',
        finalizedBy: PREPARER,
        finalizedAt: '2026-11-27T09:00:00Z',
      },
    ],
  });
  answers.set('/payroll/runs/r1/approval-chain', {
    steps: [{ decision: 'approved', decidedBy: APPROVER, decidedAt: '2026-11-26T09:00:00Z' }],
  });
});

describe('the pay audit trail', () => {
  it('names who changed pay and who approved it, for changes recorded in the dates only', async () => {
    const [changes] = await payAudit(request);
    expect(changes?.rows).toHaveLength(1);
    const row = changes?.rows[0] ?? [];
    expect(row).toContain('Payroll admin');
    expect(row.join(' ')).toContain('Approved: EMP-2');
  });

  it('names who calculated, approved and finalized each run in the dates', async () => {
    const [, runs] = await payAudit(request);
    expect(runs?.rows).toEqual([
      [
        '2026-11',
        '2026-11-01',
        '2026-11-30',
        'Regular',
        expect.any(String),
        2,
        'Payroll admin',
        '2026-11-25',
        expect.stringContaining('Approved: EMP-2 2026-11-26'),
        'Payroll admin',
        '2026-11-27',
      ],
    ]);
  });

  it('leaves a part the role cannot read empty and says so', async () => {
    refused.add('/compensation/adjustments');
    const [changes] = await payAudit(request);
    expect(changes?.rows).toEqual([]);
    expect(changes?.heading.join(' ')).toContain('cannot read');
  });
});

describe('the provident fund in the pay audit (security review of work#154, L-4)', () => {
  it('lists fund term and membership changes in the dates, with who recorded them', async () => {
    answers.set('/payroll/provident-fund', {
      terms: [
        {
          fundVersion: 1,
          employeeBasisPoints: 200,
          employerBasisPoints: 250,
          base: 'basic',
          effectiveFrom: '2026-11-01',
          recordedAt: '2026-11-02T08:00:00Z',
          recordedBy: PREPARER,
        },
      ],
      members: [],
      memberChanges: [
        {
          employmentId: 'e1',
          memberVersion: 2,
          joinedOn: '2026-11-01',
          leftOn: '2026-11-20',
          recordedAt: '2026-11-21T08:00:00Z',
          recordedBy: PREPARER,
        },
        {
          employmentId: 'e1',
          memberVersion: 1,
          joinedOn: '2026-11-01',
          recordedAt: '2026-10-30T08:00:00Z',
          recordedBy: PREPARER,
        },
      ],
    });
    const [, , fund] = await payAudit(request);
    expect(fund?.rows).toEqual([
      [
        '',
        '',
        '',
        'Fund terms',
        expect.stringContaining('employee 2%, company 2.5%'),
        '2026-11-01',
        'Payroll admin',
        '2026-11-02',
      ],
      [
        'EMP-1',
        expect.any(String),
        expect.any(String),
        'Left the fund',
        'Member 2026-11-01 to 2026-11-20',
        '2026-11-20',
        'Payroll admin',
        '2026-11-21',
      ],
    ]);
  });

  it('leaves the sheet empty with a note when the fund cannot be read', async () => {
    refused.add('/payroll/provident-fund');
    const [, , fund] = await payAudit(request);
    expect(fund?.rows).toEqual([]);
    expect(fund?.heading.join(' ')).toContain('cannot read');
  });
});
