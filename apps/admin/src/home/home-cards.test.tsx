import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { translator } from '../shell/locale';
import { initialsOf } from '../shell/top-bar-tools';
import { PayrollPanel, payrollStep } from './home-board';
import { Summary, type HomeData } from './sections';
import { TodayCard } from './today';

/**
 * The home cards of the 2 Dec 2026 restyle. What matters is that every figure shown is the one the
 * API answered, that a figure nobody answered is left out rather than shown as zero, and that both
 * languages read.
 */

const en = translator('en');
const ar = translator('ar');

const attendance = {
  onDate: '2026-12-02',
  expected: 48,
  present: 41,
  late: 3,
  absencePendingExplanation: 2,
  openExceptions: 4,
  awaitingRecalculation: 1,
};

const payroll = {
  openPeriods: 2,
  runsAwaitingApproval: 3,
  staleRuns: 1,
  unresolvedExceptions: 7,
  finalizedThisMonth: 4,
  groupsConfigured: 3,
};

const data = (extra: Partial<HomeData> = {}): HomeData => ({
  pending: { items: [], total: 4 },
  attendance,
  payroll,
  ...extra,
});

describe('the summary under the greeting', () => {
  it('says the day in one line from what was read', () => {
    const markup = renderToStaticMarkup(<Summary t={en} data={data()} />);
    expect(markup).toContain('41 of 48 at work today · 3 late · 4 waiting for you');
  });

  it('leaves out what was not answered rather than saying zero', () => {
    const markup = renderToStaticMarkup(
      <Summary t={en} data={data({ attendance: undefined, pending: undefined })} />,
    );
    expect(markup).toBe('');
  });

  it('reads in Arabic', () => {
    const markup = renderToStaticMarkup(<Summary t={ar} data={data()} />);
    expect(markup).toContain('41 من 48 في العمل اليوم');
  });
});

describe('today at work', () => {
  it('shows the share in and links to the exceptions to fix', () => {
    const markup = renderToStaticMarkup(<TodayCard t={en} language="en" attendance={attendance} />);
    expect(markup).toContain('aria-label="41 of 48 at work today"');
    expect(markup).toContain('href="/attendance?view=exceptions&amp;lang=en"');
    expect(markup).toContain(en('admin.home.day.notYet'));
  });

  it('is absent when Attendance did not answer', () => {
    expect(renderToStaticMarkup(<TodayCard t={en} language="en" attendance={undefined} />)).toBe(
      '',
    );
  });
});

describe('the payroll panel', () => {
  it('shows the month as steps and links to Payroll in the reader’s language', () => {
    const markup = renderToStaticMarkup(<PayrollPanel t={ar} language="ar" payroll={payroll} />);
    expect(markup).toContain(ar('admin.home.payroll.awaitingRow'));
    expect(markup).toContain(ar('admin.home.payrollStep.bank'));
    expect(markup).toContain('aria-current="step"');
    expect(markup).toContain('href="/payroll?lang=ar"');
  });

  it('is absent when Payroll did not answer', () => {
    expect(renderToStaticMarkup(<PayrollPanel t={en} language="en" payroll={undefined} />)).toBe(
      '',
    );
  });

  it('puts the month at its step', () => {
    const none = { ...payroll, finalizedThisMonth: 0, runsAwaitingApproval: 0, openPeriods: 0 };
    expect(payrollStep(none)).toBe('open');
    expect(payrollStep({ ...none, openPeriods: 1 })).toBe('calculate');
    expect(payrollStep({ ...none, runsAwaitingApproval: 1 })).toBe('approve');
    expect(payrollStep({ ...none, finalizedThisMonth: 1 })).toBe('bank');
  });
});

describe('the account menu initials', () => {
  it('takes the first letter of the first two words, in either script', () => {
    expect(initialsOf('Tamer Haj')).toBe('TH');
    expect(initialsOf('تامر حاج')).toBe('تح');
    expect(initialsOf('  Noa  ')).toBe('N');
  });
});
