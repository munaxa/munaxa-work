import { describe, expect, it } from 'vitest';

import { ADMINISTRATOR, attempt, configured, withOpeningBalance } from './leave-scenarios.js';
import type { Configured } from './leave-scenarios.js';
import type { EmploymentForLeave } from './leave-ports.js';

/**
 * Owner test, 10 Dec 2026: leave could be recorded for someone who does not work here. Leave is for
 * a job in force on every date asked for: not a draft, not one waiting for approval, not an ended
 * one, and not a day before it starts or after it ends.
 */

const DAY = 480;

const raise = (c: Configured, fromDate: string, toDate: string) =>
  c.harness.as(ADMINISTRATOR, () =>
    attempt(c.harness, {
      commandName: 'leave.raise-request',
      employmentId: c.employmentId,
      leaveTypeId: c.leaveTypeId,
      fromDate,
      toDate,
    }),
  );

const withJob = async (overrides: Partial<EmploymentForLeave>): Promise<Configured> => {
  const c = await configured();

  await withOpeningBalance(c, 10 * DAY);
  c.harness.employment.add({
    employmentId: c.employmentId,
    status: 'active',
    startDate: '2020-01-01',
    workingHoursPerWeek: 40,
    ...overrides,
  });
  return c;
};

describe('leave for a job in force', () => {
  it.each(['draft', 'pending_approval', 'ended'])('refuses a %s job', async (status) => {
    const c = await withJob({ status });

    expect(JSON.stringify(await raise(c, '2026-06-15', '2026-06-15'))).toContain(
      'employment_not_in_force',
    );
  });

  it('refuses a day before the job starts', async () => {
    const c = await withJob({ startDate: '2026-06-16' });

    expect(JSON.stringify(await raise(c, '2026-06-15', '2026-06-16'))).toContain(
      'employment_not_in_force',
    );
  });

  it('refuses a day after the job ends', async () => {
    const c = await withJob({ endDate: '2026-06-16' });

    expect(JSON.stringify(await raise(c, '2026-06-16', '2026-06-17'))).toContain(
      'employment_not_in_force',
    );
  });

  it('allows an active job, up to and including its last day', async () => {
    const c = await withJob({ endDate: '2026-06-16' });

    expect((await raise(c, '2026-06-15', '2026-06-16')).ok).toBe(true);
  });
});
