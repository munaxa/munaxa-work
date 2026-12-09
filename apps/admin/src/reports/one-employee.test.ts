import { describe, expect, it } from 'vitest';

import { byEmployee, reportById, REPORTS } from './catalogue';
import { headingOf } from './cells';
import { parseRequest, type ReportRequest } from './request';
import { employmentInScope, scoped, type Employee, type Workforce } from './sources';
import { translator } from '../shell/locale';

/**
 * A report for one employee (owner ask, 9 Dec 2026): the same columns, only that person's rows,
 * and the person named in the title block.
 */

const ONE = '1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b';
const OTHER = '2c3d4e5f-6071-4829-9bac-1d2e3f4a5b6c';
const RUN = '6f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';
const today = '2026-12-09';

const employee = (employmentId: string, number: string): Employee => ({
  employmentId,
  personId: employmentId,
  number,
  status: 'active',
  typeCode: 'permanent',
  startDate: '2025-01-01',
  originalHireDate: '2025-01-01',
});

const workforce = (only?: string): Workforce => {
  const all = [employee(ONE, 'axa0123'), employee(OTHER, 'axa0124')];
  return {
    byEmployment: new Map(all.map((one) => [one.employmentId, one])),
    all,
    cut: false,
    ...(only === undefined ? {} : { only }),
  };
};

describe('a report for one employee', () => {
  it('is offered on every report about people, not on counts or the journal', () => {
    const company = REPORTS.filter((report) => !byEmployee(report)).map((report) => report.id);
    expect(company).toEqual(['headcount', 'joiners-leavers', 'payroll-journal', 'payroll-cost']);
  });

  it('takes the chosen employee on dated and pay-run reports, and ignores anything else', () => {
    expect(
      parseRequest(
        reportById('daily-attendance'),
        { from: today, to: today, employee: ONE },
        today,
      ),
    ).toMatchObject({ kind: 'ok', employmentId: ONE });
    expect(
      parseRequest(reportById('payroll-summary'), { run: RUN, employee: ONE }, today),
    ).toMatchObject({ kind: 'ok', runId: RUN, employmentId: ONE });
    expect(parseRequest(reportById('headcount'), { employee: ONE }, today)).not.toHaveProperty(
      'employmentId',
    );
    expect(
      parseRequest(reportById('employee-list'), { employee: "x' or 1=1" }, today),
    ).not.toHaveProperty('employmentId');
  });

  it('keeps only that employee, and nobody the reader cannot name', () => {
    expect(scoped(workforce(ONE)).map((one) => one.number)).toEqual(['axa0123']);
    expect(employmentInScope(workforce(ONE), OTHER)).toBe(false);
    expect(employmentInScope(workforce(ONE), 'unknown')).toBe(false);
    expect(employmentInScope(workforce(), 'unknown')).toBe(true);
    expect(scoped(workforce())).toHaveLength(2);
  });

  it('names the employee in the title block instead of the department', () => {
    const request: ReportRequest = {
      language: 'en',
      t: translator('en'),
      from: today,
      to: today,
      today,
      company: 'Munaxa Group',
      employmentId: ONE,
      employeeLabel: 'axa0123 · Reem Haddad',
    };
    expect(headingOf(request, 'Employee list')[1]).toBe('Munaxa Group · axa0123 · Reem Haddad');
  });
});
