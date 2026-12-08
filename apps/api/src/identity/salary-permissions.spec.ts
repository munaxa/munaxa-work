import { CompensationPermissions } from '@work/compensation';
import { describe, expect, it } from 'vitest';

import { grantsForSession } from './mfa-sensitive-permissions.js';
import { isSalaryBearing, SALARY_VIEW, withSalaryRule } from './salary-permissions.js';
import { workPermissionCatalogue } from './work-permission-catalogue.js';

/**
 * Salaries need the salary role (owner decision, 3 Dec 2026, ADR-0088), decided over the whole
 * catalogue. The exact list at the end makes every change to the answer a reviewed diff.
 */
const CATALOGUE = workPermissionCatalogue();

const SALARY_BEARING = [
  'compensation.adjust',
  'compensation.approve',
  'compensation.component.manage',
  'compensation.export',
  'compensation.import',
  'compensation.manage',
  'compensation.plan.manage',
  'compensation.plan.publish',
  'compensation.read',
  'letter.include-salary',
  'loans.loan.manage',
  'loans.loan.read',
  'payroll.accounting',
  'payroll.adjust',
  'payroll.approve',
  'payroll.calculate',
  'payroll.export',
  'payroll.finalize',
  'payroll.manage',
  'payroll.payment',
  'payroll.read',
  'payroll.read-result',
  'payroll.reverse',
  'recruitment.offer.approve',
  'recruitment.offer.manage',
  'recruitment.offer.read',
];

const session = (grants: readonly string[], mfaSatisfied = true) =>
  withSalaryRule(grantsForSession(grants, { requirement: 'required', mfaSatisfied }));

describe('salary role (ADR-0088)', () => {
  it('is the permission Compensation declares, and is in the catalogue', () => {
    expect(SALARY_VIEW).toBe(CompensationPermissions.viewSalaries);
    expect(CATALOGUE).toContain(SALARY_VIEW);
  });

  it('covers exactly the pay permissions, and never the person’s own', () => {
    expect(CATALOGUE.filter(isSalaryBearing)).toEqual(SALARY_BEARING);
    expect(isSalaryBearing('payroll.read-own')).toBe(false);
    expect(isSalaryBearing('compensation.read-own')).toBe(false);
    expect(isSalaryBearing(SALARY_VIEW)).toBe(false);
  });

  it('drops every pay permission from an HR manager without the salary role', () => {
    const hrManager = ['people.person.read', 'compensation.read', 'payroll.read-result'];
    const { usable, withheld } = session([...hrManager, 'letter.include-salary']);
    expect([...usable]).toEqual(['people.person.read']);
    expect(withheld.size).toBe(0);
  });

  it('keeps them for the same person once they also hold the salary role', () => {
    const grants = ['people.person.read', 'compensation.read', 'payroll.read-result', SALARY_VIEW];
    expect([...session(grants).usable].sort()).toEqual([...grants].sort());
  });

  it('drops loans from HR without the salary role, since repayments show pay (review M-1)', () => {
    const hrManager = ['people.person.read', 'loans.loan.read', 'loans.loan.manage'];
    expect([...session(hrManager).usable]).toEqual(['people.person.read']);
    expect([...session([...hrManager, SALARY_VIEW]).usable].sort()).toEqual(
      [...hrManager, SALARY_VIEW].sort(),
    );
    expect([...session(['loans.loan.read-own']).usable]).toEqual(['loans.loan.read-own']);
  });

  it('gives the salary role alone no pay permission', () => {
    expect([...session([SALARY_VIEW]).usable]).toEqual([SALARY_VIEW]);
  });

  it('always leaves an employee their own payslip and compensation', () => {
    const employee = ['payroll.read-own', 'compensation.read-own'];
    expect([...session(employee).usable].sort()).toEqual([...employee].sort());
  });

  it('withholds pay with the role until two-step is passed, so the refusal says why', () => {
    const { usable, withheld } = session([SALARY_VIEW, 'compensation.read'], false);
    expect(usable.size).toBe(0);
    expect([...withheld].sort()).toEqual(['compensation.read', SALARY_VIEW]);
  });

  it('does not tell a person without the role that two-step would show them pay', () => {
    const { usable, withheld } = session(['compensation.read', 'people.person.read'], false);
    expect([...usable]).toEqual(['people.person.read']);
    expect(withheld.size).toBe(0);
  });
});
