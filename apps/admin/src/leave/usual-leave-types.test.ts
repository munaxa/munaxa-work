import { describe, expect, it } from 'vitest';

import { leaveCode } from './codes';
import { APPROVAL_STEPS } from './step-values';
import { USUAL_LEAVE_TYPES, missingUsualTypes } from './usual-leave-types';

describe('the usual leave types (owner ask, 5 Dec 2026)', () => {
  it('offers eleven day types and four hourly types, with unique codes Leave accepts', () => {
    expect(USUAL_LEAVE_TYPES.filter((one) => one.unit === 'days')).toHaveLength(11);
    expect(USUAL_LEAVE_TYPES.filter((one) => one.unit === 'hours')).toHaveLength(4);
    const codes = USUAL_LEAVE_TYPES.map((one) => one.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(leaveCode(code)).toBe(code);
  });

  it('names every type in English and Arabic and names known approval steps', () => {
    for (const usual of USUAL_LEAVE_TYPES) {
      expect(usual.name.en.length).toBeGreaterThan(2);
      expect(usual.name.ar).toMatch(/[؀-ۿ]/);
      expect(usual.steps.length).toBeGreaterThan(0);
      for (const step of usual.steps) expect(APPROVAL_STEPS).toContain(step);
    }
  });

  it('leaves overtime to the overtime claim instead of adding an "extra hours" leave', () => {
    expect(USUAL_LEAVE_TYPES.some((one) => /overtime|extra/i.test(one.name.en))).toBe(false);
  });

  it('skips a type already there by code or by English name', () => {
    const missing = missingUsualTypes([
      { code: 'demo-annual', name: { en: 'Annual leave' } },
      { code: 'sick', name: { en: 'Illness' } },
    ]);
    const codes = missing.map((one) => one.code);
    expect(codes).not.toContain('annual');
    expect(codes).not.toContain('sick');
    expect(codes).toContain('sick-hourly');
    expect(missing).toHaveLength(USUAL_LEAVE_TYPES.length - 2);
  });

  it('keeps the doctor first on sick and hospital sick leave, as on the form', () => {
    for (const code of ['sick', 'hospital-sick']) {
      expect(USUAL_LEAVE_TYPES.find((one) => one.code === code)?.steps[0]).toBe('company_doctor');
    }
  });

  it('sends hourly leave through the same approval steps as day leave (owner, 5 Dec 2026)', () => {
    for (const usual of USUAL_LEAVE_TYPES.filter((one) => one.unit === 'hours')) {
      expect(usual.steps).toEqual(['line_manager', 'hr']);
    }
  });

  it('matches the copy the Testing loader uses (tooling/testing-data/usual-leave-types.mjs)', async () => {
    const copy = new URL('../../../../tooling/testing-data/usual-leave-types.mjs', import.meta.url);
    const loaded = (await import(copy.href)) as { readonly USUAL_LEAVE_TYPES: unknown };
    expect(JSON.parse(JSON.stringify(loaded.USUAL_LEAVE_TYPES))).toEqual(
      JSON.parse(JSON.stringify(USUAL_LEAVE_TYPES)),
    );
  });
});
