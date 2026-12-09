import { describe, expect, it } from 'vitest';

import { featureFor } from './catalogue.js';

describe('the catalogue decides every module', () => {
  it('leaves announcements ungated and puts loans under payroll', () => {
    expect(featureFor('announcements.announcement.manage')).toBeNull();
    expect(featureFor('announcements.announcement.read-own')).toBeNull();
    expect(featureFor('loans.loan.manage')).toBe('payroll');
  });

  it('names no module that declares a permission as unlisted', () => {
    const declared = [
      'announcements',
      'assets',
      'attendance',
      'career',
      'compensation',
      'document',
      'employment',
      'identity',
      'learning',
      'leave',
      'letter',
      'loans',
      'onboarding',
      'organization',
      'payroll',
      'people',
      'performance',
      'recruitment',
      'relations',
      'workflow',
    ];
    for (const module of declared) {
      expect(featureFor(`${module}.read`) ?? 'core').not.toMatch(/^unlisted\./);
    }
  });
});
