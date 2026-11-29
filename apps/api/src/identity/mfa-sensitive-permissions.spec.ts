import { describe, expect, it } from 'vitest';

import { grantsForSession, isMfaSensitive } from './mfa-sensitive-permissions.js';
import { workPermissionCatalogue } from './work-permission-catalogue.js';

/**
 * Which Work permissions need a second factor (H-5, ADR-0081), decided over the whole declared
 * catalogue rather than over examples, so a permission added to a sensitive module later is seen
 * here as a change to this list.
 */
const SENSITIVE = [
  'compensation.adjust',
  'compensation.approve',
  'compensation.component.manage',
  'compensation.export',
  'compensation.import',
  'compensation.manage',
  'compensation.plan.manage',
  'compensation.plan.publish',
  'compensation.read',
  'document.audit',
  'document.download',
  'document.manage',
  'document.read',
  'document.read-sensitive',
  'document.type.manage',
  'document.verify',
  'identity.delegation.manage',
  'identity.employment-link.manage',
  'identity.invitation.manage',
  'identity.membership.manage',
  'identity.portal.manage',
  'identity.user.manage',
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
  'people.export',
  'people.identifier.manage',
  'people.identifier.read',
  'people.identifier.read-value',
  'people.import',
  'people.person.read-sensitive',
];

describe('the permissions that need a second factor', () => {
  it('are exactly these, over the whole catalogue', () => {
    expect(workPermissionCatalogue().filter(isMfaSensitive).sort()).toEqual(SENSITIVE);
  });

  it("leave a person's own pay, payslips and documents usable on a password", () => {
    for (const own of ['compensation.read-own', 'payroll.read-own', 'document.read-own']) {
      expect([own, isMfaSensitive(own)]).toEqual([own, false]);
    }
  });

  it('leave reading who is a member, and the people record without identifiers, usable', () => {
    for (const plain of [
      'identity.membership.read',
      'people.person.read',
      'people.person.manage',
      'leave.approve-team',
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
