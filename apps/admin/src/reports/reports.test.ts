import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { REPORT_IDS, REPORTS, reportById, reportsFor } from './catalogue';
import { codeLabel, fromBasisPoints, fromMinor, hours, inUnit, sumMinor } from './cells';
import { fileNameOf, parseRequest } from './request';
import { translator } from '../shell/locale';

/**
 * The report list, the choices a download is checked against, and the cell arithmetic.
 *
 * Money is never put through floating point: an amount is written from its minor units as Payroll
 * published it, three decimals for the dinar.
 */

const CATALOGUES = {
  en: JSON.parse(readFileSync(new URL('../../locales/en.json', import.meta.url), 'utf8')) as {
    admin: { reports: Record<string, unknown> };
  },
  ar: JSON.parse(readFileSync(new URL('../../locales/ar.json', import.meta.url), 'utf8')) as {
    admin: { reports: Record<string, unknown> };
  },
};

const keysOf = (value: unknown, prefix = ''): string[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, inner]) => keysOf(inner, `${prefix}${key}.`))
    : [prefix.slice(0, -1)];

const UNIT = '0b5e1c2a-7d4f-4a51-9a3e-0e6f5b7c9d11';
const RUN = '6f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';

describe('the report list', () => {
  it("has the 14 HR reports, the accountant's reports, the bank list and the nine of 13 Dec, titled in both languages", () => {
    expect(REPORTS).toHaveLength(29);
    expect(REPORTS.map((report) => report.id)).toEqual([...REPORT_IDS]);
    for (const language of ['en', 'ar'] as const) {
      const t = translator(language);
      for (const report of REPORTS) {
        expect(t(`admin.reports.report.${report.id}.title`)).not.toContain('admin.reports');
        expect(t(`admin.reports.report.${report.id}.lead`)).not.toContain('admin.reports');
      }
    }
  });

  it('carries the same words in English and Arabic', () => {
    expect(keysOf(CATALOGUES.ar.admin.reports).sort()).toEqual(
      keysOf(CATALOGUES.en.admin.reports).sort(),
    );
  });

  it('never translates the name Munaxa', () => {
    const arabic = JSON.stringify(CATALOGUES.ar.admin.reports);
    expect(arabic).not.toMatch(/مناكسا|موناكسا|مونكسا/u);
  });

  it('shows a report only to a person holding its export permission', () => {
    expect(reportsFor([])).toEqual([]);
    const hr = reportsFor(['employment.export', 'attendance.export', 'leave.export']);
    expect(hr.map((report) => report.group)).not.toContain('pay');
    expect(hr).toHaveLength(16);
    const pay = reportsFor(['payroll.export', 'compensation.export']).map((report) => report.id);
    expect(pay).toEqual([
      'payroll-summary',
      'social-security',
      'salary-changes',
      'payroll-journal',
      'tax-withholding',
      'tax-year',
      'payroll-cost',
      'pay-audit',
      'salary-register',
      'leave-liability',
      'end-of-service',
      'loans-outstanding',
    ]);
  });

  it('keeps every pay report behind a pay permission, which the salary role decides', () => {
    for (const id of [
      'payroll-summary',
      'social-security',
      'salary-changes',
      'payroll-journal',
      'tax-withholding',
      'tax-year',
      'payroll-cost',
      'salary-register',
      'leave-liability',
      'end-of-service',
      'loans-outstanding',
    ] as const) {
      expect(['payroll.export', 'compensation.export']).toContain(reportById(id).permission);
    }
  });
});

describe('what a download asks for', () => {
  const today = '2026-12-07';

  it('takes a snapshot date, or today when none is given', () => {
    const list = reportById('employee-list');
    expect(parseRequest(list, { asOf: '2026-06-30', unit: UNIT }, today)).toEqual({
      kind: 'ok',
      from: '2026-06-30',
      to: '2026-06-30',
      unitId: UNIT,
    });
    expect(parseRequest(list, { asOf: '2026-02-30' }, today)).toMatchObject({ from: today });
  });

  it('refuses a period that ends before it starts, or is longer than the report allows', () => {
    const daily = reportById('daily-attendance');
    expect(parseRequest(daily, { from: '2026-12-07', to: '2026-12-01' }, today)).toEqual({
      kind: 'problem',
      problem: 'dates',
    });
    expect(parseRequest(daily, { from: '2026-01-01', to: '2026-12-01' }, today)).toEqual({
      kind: 'problem',
      problem: 'too-long',
    });
    expect(parseRequest(daily, { from: '2026-11-01', to: '2026-11-30' }, today)).toMatchObject({
      kind: 'ok',
    });
  });

  it('ignores a department that is not an identifier, and needs a pay run for the pay reports', () => {
    const list = reportById('employee-list');
    expect(parseRequest(list, { unit: "x' or 1=1" }, today)).not.toHaveProperty('unitId');
    const summary = reportById('payroll-summary');
    expect(parseRequest(summary, {}, today)).toEqual({ kind: 'problem', problem: 'run' });
    expect(parseRequest(summary, { run: RUN }, today)).toMatchObject({ kind: 'ok', runId: RUN });
  });

  it('names the file after the report and its dates', () => {
    expect(fileNameOf('employee-list', today, today)).toBe('munaxa-employee-list-2026-12-07.xlsx');
    expect(fileNameOf('leave-taken', '2026-11-01', '2026-11-30')).toBe(
      'munaxa-leave-taken-2026-11-01-to-2026-11-30.xlsx',
    );
  });
});

describe('the cells', () => {
  it('writes money from minor units exactly', () => {
    expect(fromMinor('512250', 3)).toBe('512.250');
    expect(fromMinor('-5', 3)).toBe('-0.005');
    expect(fromMinor(123n, 0)).toBe('123');
    expect(fromMinor(undefined, 3)).toBeUndefined();
    expect(sumMinor(['100000000000000001', '1', undefined, 'x'])).toBe(100000000000000002n);
  });

  it('writes rates and durations', () => {
    expect(fromBasisPoints(750)).toBe(0.075);
    expect(hours(90)).toBe(1.5);
    expect(inUnit(960, 'days')).toBe(2);
    expect(inUnit(90, 'hours')).toBe(1.5);
  });

  it('shows a readable label for a code the catalogue does not know', () => {
    const t = translator('en');
    expect(codeLabel(t, 'employmentStatus', 'active')).toBe('Active');
    expect(codeLabel(t, 'endReason', 'some_new_reason')).toBe('Some new reason');
    expect(codeLabel(t, 'endReason', undefined)).toBeUndefined();
  });
});
