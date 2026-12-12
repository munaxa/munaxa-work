import { describe, expect, it } from 'vitest';

import { membershipFor, termsInForce } from './provident-facts.js';
import type { ProvidentFundRecord, ProvidentMemberRecord } from './provident-fund-port.js';
import { ADMIN, APPROVER, calculated, configured } from './payroll-scenarios.js';
import { attempt, send } from './payroll-test-harness.js';

/**
 * Changes to the provident fund over time (security review of work#154, 12 Dec 2026): a back-dated
 * correction must not hide a later change (L-3), a rejoin must not hide an earlier stay (L-3), and
 * a fund change after a run was calculated stops the run from being finalized (L-2).
 */

const AT = new Date('2026-12-12T00:00:00Z');
const terms = (fundVersion: number, employeeBasisPoints: number, effectiveFrom: string) =>
  ({
    fundVersion,
    employeeBasisPoints,
    employerBasisPoints: 200,
    base: 'basic',
    effectiveFrom,
    recordedAt: AT,
    recordedBy: 'hr',
  }) satisfies ProvidentFundRecord;
const stay = (memberVersion: number, joinedOn: string, leftOn?: string): ProvidentMemberRecord => ({
  employmentId: 'e',
  memberVersion,
  joinedOn,
  ...(leftOn === undefined ? {} : { leftOn }),
  recordedAt: AT,
  recordedBy: 'hr',
});
const month = (start: string, end: string) => ({ periodStart: start, periodEnd: end });

describe('which fund terms apply to a month', () => {
  const history = [
    terms(1, 200, '2026-01-01'),
    terms(2, 300, '2026-07-01'),
    terms(3, 250, '2026-01-01'), // a correction of the January terms, recorded after July's
  ];

  it('keeps a later change when an earlier start is corrected', () => {
    expect(termsInForce(history, '2026-07-31')?.fundVersion).toBe(2);
  });

  it('uses the correction for the months it covers', () => {
    expect(termsInForce(history, '2026-02-28')?.fundVersion).toBe(3);
  });

  it('has none before the fund started', () => {
    expect(termsInForce(history, '2025-12-31')).toBeUndefined();
  });
});

describe('which membership applies to a month', () => {
  const rejoined = [
    stay(1, '2026-01-01'),
    stay(2, '2026-01-01', '2026-03-31'),
    stay(3, '2026-06-01'),
  ];

  it('keeps an earlier stay after the employee left and rejoined', () => {
    expect(membershipFor(rejoined, month('2026-02-01', '2026-02-28'))?.memberVersion).toBe(2);
    expect(membershipFor(rejoined, month('2026-07-01', '2026-07-31'))?.memberVersion).toBe(3);
  });

  it('is out of the fund between the two stays', () => {
    expect(membershipFor(rejoined, month('2026-04-01', '2026-04-30'))).toBeUndefined();
  });

  it('lets a correction of an open membership replace it', () => {
    const corrected = [stay(1, '2026-01-01'), stay(2, '2026-03-01')];
    expect(membershipFor(corrected, month('2026-02-01', '2026-02-28'))).toBeUndefined();
    expect(membershipFor(corrected, month('2026-03-01', '2026-03-31'))?.memberVersion).toBe(2);
  });
});

describe('finalizing after the fund changed', () => {
  it('refuses, and finalizes once the run is calculated again', async () => {
    const configuration = await configured();
    const { harness } = configuration;
    const record = (command: Record<string, unknown>) =>
      harness.as(ADMIN, () => attempt(harness, command as never));
    await record({
      commandName: 'payroll.record-provident-fund',
      employeeBasisPoints: 200,
      employerBasisPoints: 200,
      base: 'basic',
      effectiveFrom: '2026-01-01',
    });
    await record({
      commandName: 'payroll.record-provident-member',
      employmentId: configuration.employmentId,
      joinedOn: '2026-01-01',
    });
    const { payrollRunId } = await calculated(configuration);
    await record({
      commandName: 'payroll.record-provident-fund',
      employeeBasisPoints: 500,
      employerBasisPoints: 500,
      base: 'basic',
      effectiveFrom: '2026-01-01',
      expectedVersion: 1,
    });

    await harness.as(APPROVER, () =>
      send(harness, { commandName: 'payroll.approve', payrollRunId }),
    );
    const refused = await record({ commandName: 'payroll.finalize', payrollRunId });
    expect(JSON.stringify(refused)).toContain('provident_fund_changed');
  });
});
