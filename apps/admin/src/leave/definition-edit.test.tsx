import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import { translator, type Language } from '../shell/locale';
import { LimitsChange, TypeChange, TypeDelete } from './definition-edit';
import { capShown, documentRuleFrom, documentRuleOf, limitsFrom } from './revise-values';

/**
 * Changing a leave type or rule after it is in use (owner ask, 6 Dec 2026): only for people who
 * may manage leave, never on a replaced version, opening on what is set now, and every cap sent in
 * minutes with a blank cap removed.
 */

const SICK: LeaveTypeView = {
  leaveTypeId: '01900000-0000-7000-8000-00000000t002',
  code: 'sick',
  name: { en: 'Sick leave', ar: 'إجازة مرضية' },
  unit: 'days',
  paidTreatmentCode: 'paid',
  accrues: true,
  requiresAttachment: true,
  requiresReplacement: false,
  requiresContact: false,
  requiresAddress: false,
  status: 'published',
  versionNumber: 1,
  version: 2,
};

const RULE: LeavePolicyView = {
  leavePolicyId: '01900000-0000-7000-8000-00000000p002',
  leaveTypeId: SICK.leaveTypeId,
  code: 'sick-rule',
  name: SICK.name,
  versionNumber: 1,
  status: 'published',
  effectiveFrom: '2026-01-01',
  durationBasis: 'working_days',
  accrualMethod: 'none',
  carryOverMethod: 'none',
  leaveYearCalendar: 'gregorian',
  approvalsRequired: 2,
  version: 4,
  limits: {
    minimumNoticeDays: 0,
    maximumBackdateDays: 7,
    maximumPerRequestMinutes: 4800,
    attachmentRequiredBeyondMinutes: 960,
  },
  assignments: [],
};

const formOf = (entries: Record<string, string>): FormData => {
  const form = new FormData();
  for (const [key, value] of Object.entries(entries)) form.append(key, value);
  return form;
};

describe.each<Language>(['en', 'ar'])('changing leave set-up (%s)', (language) => {
  const t = translator(language);

  it('offers the type change with its rule and current document choice', () => {
    const html = renderToStaticMarkup(
      <TypeChange
        t={t}
        language={language}
        back="/leave/setup"
        type={SICK}
        rules={[RULE]}
        canChange
      />,
    );
    expect(html).toContain(`value="${RULE.leavePolicyId}:4"`);
    expect(html).toContain('name="expectedVersion" value="2"');
    expect(html).toMatch(/<option value="after2" selected=""/);
    expect(html).not.toMatch(/admin\.leaveEdit\./);
  });

  it('opens the limits on what is set now, in the type unit', () => {
    const html = renderToStaticMarkup(
      <LimitsChange t={t} back="/leave/setup" policy={RULE} unit="days" canChange />,
    );
    expect(html).toContain('name="perRequest"');
    expect(html).toMatch(/name="perRequest"[^>]*value="10"/);
    expect(html).toMatch(/name="maximumBackdateDays"[^>]*value="7"/);
    expect(html).not.toMatch(/admin\.leaveEdit\./);
  });

  it('shows nothing to people who may not change leave, or on a replaced version', () => {
    expect(
      renderToStaticMarkup(
        <TypeChange t={t} language={language} back="/" type={SICK} rules={[]} canChange={false} />,
      ),
    ).toBe('');
    expect(
      renderToStaticMarkup(
        <LimitsChange
          t={t}
          back="/"
          policy={{ ...RULE, status: 'superseded' }}
          unit="days"
          canChange
        />,
      ),
    ).toBe('');
  });
});

describe('revise values', () => {
  it('sends caps in minutes and removes a blank cap', () => {
    const body = limitsFrom(
      formOf({ perRequest: '5', perYear: '', consecutive: '2.5', minimumNoticeDays: '3' }),
      'days',
    );
    expect(body).toEqual({
      maximumPerRequestMinutes: 2400,
      maximumPerYearMinutes: null,
      maximumConsecutiveMinutes: 1200,
      minimumNoticeDays: 3,
    });
    expect(limitsFrom(formOf({ perRequest: '4' }), 'hours').maximumPerRequestMinutes).toBe(240);
  });

  it('never sends a negative limit', () => {
    expect(
      limitsFrom(formOf({ perRequest: '-2', maximumBackdateDays: '-1' }), 'days'),
    ).toMatchObject({
      maximumPerRequestMinutes: 0,
      maximumBackdateDays: 0,
    });
  });

  it('reads and shows the document choice', () => {
    expect(documentRuleOf(undefined, false)).toBe('none');
    expect(documentRuleOf(0, true)).toBe('always');
    expect(documentRuleOf(1440, true)).toBe('after3');
    expect(documentRuleOf(999, true)).toBe('always');
    expect(documentRuleFrom(formOf({ document: 'after1' }))).toBe('after1');
    expect(documentRuleFrom(formOf({ document: 'nonsense' }))).toBe('none');
    expect(capShown(RULE.limits, 'perRequest', 'days')).toBe('10');
    expect(capShown(undefined, 'perYear', 'hours')).toBe('');
  });
});

describe('deleting a leave type (owner, 14 Dec 2026)', () => {
  const draw = (type: LeaveTypeView, canChange: boolean): string =>
    renderToStaticMarkup(
      <TypeDelete
        t={translator('en')}
        language="en"
        back="/settings/leave"
        type={type}
        canChange={canChange}
      />,
    );

  it('asks once more, saying requests already made stay, and sends the version it saw', () => {
    const markup = draw(SICK, true);
    expect(markup).toContain('Delete this leave type');
    expect(markup).toContain('Requests and balances already made with it stay');
    expect(markup).toContain(`value="${SICK.leaveTypeId}"`);
    expect(markup).toContain('name="expectedVersion" value="2"');
  });

  it('is not there for somebody who may not change leave types, or for a deleted one', () => {
    expect(draw(SICK, false)).toBe('');
    expect(draw({ ...SICK, status: 'superseded' }, true)).toBe('');
  });
});
