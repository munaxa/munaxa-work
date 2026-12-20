import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { REPORTS, reportsFor } from './catalogue';
import { ReportsPage } from './reports-page';
import { translator } from '../shell/locale';

/** The Reports page as one builder (owner, 13 Dec 2026). */

const page = (selected?: string, query?: string, grants = ['leave.export', 'payroll.export']) =>
  renderToStaticMarkup(
    <ReportsPage
      t={translator('en')}
      language="en"
      reports={reportsFor(grants)}
      departments={[]}
      employees={[]}
      runs={[]}
      leaveTypes={[{ value: '3d4e5f60-7182-493a-8bcd-2e3f4a5b6c7d', label: 'Annual leave' }]}
      today="2026-12-13"
      {...(selected === undefined ? {} : { selected })}
      {...(query === undefined ? {} : { query })}
    />,
  );

describe('the report builder page', () => {
  it('lists only the reports the role allows and opens the first one', () => {
    const html = page(undefined, undefined, ['leave.export']);
    expect(html).toContain('Leave balances');
    expect(html).not.toContain('Salary register');
    expect(html).toContain('action="/reports/leave-balances"');
  });

  it('shows the chosen report with its leave type, file language and columns', () => {
    const html = page('leave-taken');
    expect(html).toContain('action="/reports/leave-taken"');
    expect(html).toContain('name="leaveType"');
    expect(html).toContain('name="file"');
    expect(html).toContain('Columns in the file');
    expect(html).toContain('aria-current="page"');
  });

  it('marks the pay reports as needing the salary viewer role', () => {
    expect(page('leave-liability')).toContain('needs the salary viewer role');
  });

  it('narrows the list to the search, keeping the chosen report open', () => {
    const html = page('leave-taken', 'liability');
    expect(html).toContain('Leave liability');
    expect(html).not.toContain('>Who is off<');
    expect(html).toContain('action="/reports/leave-taken"');
    expect(REPORTS.length).toBe(30);
  });
});
