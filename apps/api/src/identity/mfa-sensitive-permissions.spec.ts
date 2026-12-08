import { describe, expect, it } from 'vitest';

import { grantsForSession, isMfaSensitive } from './mfa-sensitive-permissions.js';
import { workPermissionCatalogue } from './work-permission-catalogue.js';

/**
 * Which Work permissions need a second factor (H-5, ADR-0081), decided over the whole declared
 * catalogue rather than over examples. The properties come first, because they are what keeps a
 * permission added later correct; the exact list after them makes every change to the answer a
 * reviewed diff.
 */
const CATALOGUE = workPermissionCatalogue();

const SENSITIVE = [
  'attendance.export',
  'attendance.import',
  'compensation.adjust',
  'compensation.approve',
  'compensation.component.manage',
  'compensation.export',
  'compensation.import',
  'compensation.manage',
  'compensation.plan.manage',
  'compensation.plan.publish',
  'compensation.read',
  'compensation.salary.read',
  'document.audit',
  'document.download',
  'document.manage',
  'document.read',
  'document.read-sensitive',
  'document.type.manage',
  'document.verify',
  'employment.export',
  'employment.import',
  'identity.approval-cover.manage',
  'identity.delegation.manage',
  'identity.employee-login.manage',
  'identity.employment-link.manage',
  'identity.invitation.manage',
  'identity.membership.manage',
  'identity.portal.manage',
  'identity.user.manage',
  'leave.approve',
  'leave.approve-medical',
  'leave.export',
  'leave.read',
  'letter.include-salary',
  'loans.loan.manage',
  'loans.loan.read',
  'onboarding.export',
  'organization.export',
  'organization.import',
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
  'people.address.manage',
  'people.address.read',
  'people.contact.manage',
  'people.contact.read',
  'people.duplicate.read',
  'people.duplicate.review',
  'people.emergency-contact.manage',
  'people.emergency-contact.read',
  'people.export',
  'people.history.manage',
  'people.history.read',
  'people.identifier.manage',
  'people.identifier.read',
  'people.identifier.read-value',
  'people.import',
  'people.nationality.manage',
  'people.nationality.read',
  'people.note.read',
  'people.note.write',
  'people.person.merge',
  'people.person.read-sensitive',
  'performance.calibrate',
  'performance.review.read-all',
  'performance.talent.manage',
  'performance.talent.read',
  'recruitment.export',
  'recruitment.import',
  'recruitment.offer.approve',
  'recruitment.offer.manage',
  'recruitment.offer.read',
  'relations.action.issue',
  'relations.category.manage',
  'relations.investigation.conduct',
  'relations.investigation.read-findings',
  'relations.ladder.manage',
  'relations.violation.read',
  'relations.violation.record',
  'workflow.definition.manage',
  'workflow.group.manage',
];

describe('the permissions that need a second factor', () => {
  it('include every export and every import, in every module', () => {
    const bulk = CATALOGUE.filter((permission) => /\.(export|import)$/.test(permission));
    expect(bulk.length).toBeGreaterThan(10);
    for (const permission of bulk)
      expect([permission, isMfaSensitive(permission)]).toEqual([permission, true]);
  });

  it('include everything in pay, payroll, documents and employee relations but their catalogues', () => {
    for (const permission of CATALOGUE.filter((name) =>
      /^(compensation|payroll|document|relations)\./.test(name),
    )) {
      const expected =
        !/-own$/.test(permission) &&
        !['document.type.read', 'relations.category.read', 'relations.ladder.read'].includes(
          permission,
        );
      expect([permission, isMfaSensitive(permission)]).toEqual([permission, expected]);
    }
  });

  it("never include a person's own records or a manager's own team", () => {
    for (const permission of CATALOGUE.filter((name) => /-(own|about-self|team)$/.test(name))) {
      expect([permission, isMfaSensitive(permission)]).toEqual([permission, false]);
    }
  });

  it("include a person's private record, and leave the plain record usable", () => {
    for (const permission of CATALOGUE.filter((name) => name.startsWith('people.'))) {
      const plain =
        /^people\.(person\.(read|manage)$|read-own$|tag\.|capability\.|preference\.)/.test(
          permission,
        );
      expect([permission, isMfaSensitive(permission)]).toEqual([permission, !plain]);
    }
  });

  it('include salary letters, offers, leave reasons, approval routing and organisation-wide talent', () => {
    for (const permission of [
      'letter.include-salary',
      'recruitment.offer.read',
      'recruitment.offer.manage',
      'leave.read',
      'leave.export',
      'workflow.definition.manage',
      'workflow.group.manage',
      'performance.review.read-all',
      'performance.talent.read',
      'performance.calibrate',
      'identity.membership.manage',
      'identity.employee-login.manage',
    ]) {
      expect([permission, isMfaSensitive(permission)]).toEqual([permission, true]);
    }
  });

  it('are exactly these, over the whole catalogue', () => {
    expect(CATALOGUE.filter(isMfaSensitive).sort()).toEqual(SENSITIVE);
  });

  it('leave reading who is a member, and ordinary work, usable on a password', () => {
    for (const plain of [
      'identity.membership.read',
      'people.person.read',
      'leave.request',
      'attendance.read',
      'organization.unit.read',
      'workflow.approval.decide',
    ]) {
      expect([plain, isMfaSensitive(plain)]).toEqual([plain, false]);
    }
  });
});

describe('splitting a session’s grants', () => {
  const grants = ['payroll.read', 'payroll.read-own', 'people.person.read'];

  it('withholds the sensitive ones from a session that did not pass a second factor', () => {
    for (const mfaSatisfied of [false, undefined]) {
      const split = grantsForSession(grants, {
        requirement: 'required',
        ...(mfaSatisfied === undefined ? {} : { mfaSatisfied }),
      });
      expect([...split.usable]).toEqual(['payroll.read-own', 'people.person.read']);
      expect([...split.withheld]).toEqual(['payroll.read']);
    }
  });

  it('withholds nothing once the session passed one, or where the requirement is off', () => {
    for (const session of [
      { requirement: 'required', mfaSatisfied: true },
      { requirement: 'off', mfaSatisfied: false },
    ] as const) {
      const split = grantsForSession(grants, session);
      expect([...split.usable]).toEqual(grants);
      expect(split.withheld.size).toBe(0);
    }
  });
});
