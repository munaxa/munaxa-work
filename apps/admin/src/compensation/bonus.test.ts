import { describe, expect, it } from 'vitest';
import type {
  CompensationComponentView,
  RecurringCompensationView,
} from '@work/compensation/contracts';

import {
  baseOf,
  bonusQueryOf,
  bonusRequestOf,
  hundredthsOf,
  lineFor,
  problemOf,
  timesOf,
  type BonusRequest,
} from './bonus';
import type { Employee } from '../reports/sources';

/** "Add a bonus" (owner, 13 Dec 2026): the arithmetic and the checks before anything is sent. */

const ID = '0190abcd-1234-4567-89ab-0123456789ab';
const BASIC = '0190abcd-0000-4567-89ab-000000000001';
const SITE = '0190abcd-0000-4567-89ab-000000000002';
const TRAVEL = '0190abcd-0000-4567-89ab-000000000003';

const component = (
  componentId: string,
  kind: string,
  payrollTreatmentCode: string,
): CompensationComponentView =>
  ({ componentId, kind, payrollTreatmentCode, code: kind }) as CompensationComponentView;

const record = (componentId: string, amountMinor: string, approvalState = 'approved') =>
  ({
    componentId,
    approvalState,
    amount: { amountMinor, currencyCode: 'JOD', currencyExponent: 3, amount: '' },
  }) as RecurringCompensationView;

const COMPONENTS = new Map([
  [BASIC, component(BASIC, 'base', 'ordinary')],
  [SITE, component(SITE, 'allowance', 'jo.site_allowance')],
  [TRAVEL, component(TRAVEL, 'allowance', 'jo.expense_reimbursement')],
]);

// The accountant's payslip of 12 Dec: basic 1,871 + site allowance 200.
const RECORDS = [record(BASIC, '1871000'), record(SITE, '200000'), record(TRAVEL, '50000')];

const employee = { employmentId: ID, number: 'EMP-1' } as Employee;

const request = (over: Partial<BonusRequest>): BonusRequest => ({
  scope: 'company',
  mode: 'times',
  basis: 'basic',
  payableOn: '2026-12-31',
  componentId: ID,
  times: '2.5',
  ...over,
});

describe('a bonus as a multiple of salary', () => {
  it('reads 1, 2, 2.5 and 0.75 salaries, and refuses nothing, negatives and more than 24', () => {
    expect(hundredthsOf('1')).toBe(100n);
    expect(hundredthsOf('2.5')).toBe(250n);
    expect(hundredthsOf('0.75')).toBe(75n);
    expect(hundredthsOf('0')).toBeUndefined();
    expect(hundredthsOf('-1')).toBeUndefined();
    expect(hundredthsOf('24.01')).toBeUndefined();
    expect(hundredthsOf('2.555')).toBeUndefined();
    expect(hundredthsOf('two')).toBeUndefined();
  });

  it('takes the multiple of the basic salary, or of the full fixed pay without expenses', () => {
    expect(baseOf(RECORDS, COMPONENTS, 'basic')).toBe(1_871_000n);
    expect(baseOf(RECORDS, COMPONENTS, 'fixed')).toBe(2_071_000n);
    expect(baseOf([record(BASIC, '1000000', 'pending')], COMPONENTS, 'basic')).toBe(0n);
  });

  it('works each amount out to the fils, half up', () => {
    expect(timesOf(1_871_000n, 250n)).toBe(4_677_500n);
    expect(timesOf(1_701_333n, 150n)).toBe(2_552_000n);
    const line = lineFor(request({ basis: 'fixed' }), employee, RECORDS, COMPONENTS, 'JOD');
    expect(line).toMatchObject({ baseMinor: 2_071_000n, amountMinor: 5_177_500n });
  });

  it('leaves out a person with no salary rather than giving them nothing', () => {
    expect(lineFor(request({}), employee, [], COMPONENTS, 'JOD')).toEqual({ employee });
  });

  it('gives everyone the same fixed amount', () => {
    const line = lineFor(
      request({ mode: 'fixed', amount: '150.5' }),
      employee,
      [],
      COMPONENTS,
      'JOD',
    );
    expect(line.amountMinor).toBe(150_500n);
  });
});

describe('the checks before anything is read', () => {
  it('needs the person or department its scope names, a date, an item and an amount', () => {
    expect(problemOf(request({}))).toBeUndefined();
    expect(problemOf(request({ scope: 'person' }))).toBe('scope');
    expect(problemOf(request({ scope: 'department', unitId: 'x' }))).toBe('scope');
    expect(problemOf(request({ payableOn: '' }))).toBe('date');
    expect(problemOf(request({ componentId: '' }))).toBe('component');
    expect(problemOf(request({ times: '0' }))).toBe('times');
    expect(problemOf(request({ mode: 'fixed', amount: '0' }))).toBe('amount');
    expect(problemOf(request({ mode: 'fixed', amount: '10.1234' }))).toBe('amount');
  });

  it('reads back the same request from the address it writes', () => {
    const asked = request({ scope: 'person', employmentId: ID, note: 'Year end' });
    const query = new URLSearchParams(bonusQueryOf(asked));
    const back = bonusRequestOf((name) => query.get(name) ?? undefined);
    expect(back).toEqual(asked);
  });
});
