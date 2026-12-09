import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./actions', () => ({
  calculatePayroll: vi.fn(),
  approvePayrollRun: vi.fn(),
  finalizePayrollRun: vi.fn(),
  reversePayrollRun: vi.fn(),
  defineDeduction: vi.fn(),
}));

import { RunActions } from './controls';
import { ReviewSection } from './review';
import { exceptionReason } from './run';
import { payrollTranslator } from './locale';
import { aRun, anException } from './payroll.fixture';
import type { PayrollRunReviewView } from '@work/payroll/contracts';
import type { SessionProfile } from '../shell/session-profile';

const en = payrollTranslator('en');
const ar = payrollTranslator('ar');
const html = (node: ReactNode): string => renderToStaticMarkup(<>{node}</>);
const approver: SessionProfile = { tenantId: 't', membershipId: 'm', grants: ['payroll.approve'] };

const REVIEW: PayrollRunReviewView = {
  payrollRunId: aRun().payrollRunId,
  items: [
    {
      payrollResultId: '01900000-0000-7000-8000-0000000000r1',
      employmentId: anException().employmentId,
      codes: ['ssc_wage_changed_since_january', 'below_minimum_wage'],
    },
  ],
  digest: '1a2b3c4d',
};

/** Independent payroll audit, 9 Dec 2026, finding 11. */
describe('review before approval', () => {
  it('lists each person with what to check, in words, linking to the payslip', () => {
    const markup = html(
      <ReviewSection
        t={en}
        language="en"
        review={REVIEW}
        names={new Map([[anException().employmentId, 'Reem Haddadin']])}
      />,
    );
    expect(markup).toContain('Reem Haddadin');
    // The sentence is HTML-escaped (an apostrophe), so its opening words stand for it.
    expect(markup).toContain(en('payroll.review.ssc_wage_changed_since_january').slice(0, 40));
    expect(markup).toContain(en('payroll.review.below_minimum_wage'));
    expect(markup).toContain('/payroll/results/01900000-0000-7000-8000-0000000000r1');
  });

  it('replaces the one-click Approve with a form carrying the digest and a box to tick', () => {
    const markup = html(
      <RunActions
        t={en}
        language="en"
        run={aRun()}
        exceptions={[]}
        profile={approver}
        review={REVIEW}
      />,
    );
    expect(markup).toContain('name="reviewDigest" value="1a2b3c4d"');
    expect(markup).toContain('name="reviewed"');
    expect(markup).toContain(en('admin.payrollRun.reviewConfirm'));
  });

  it('keeps the one-click Approve when nothing is flagged', () => {
    const markup = html(
      <RunActions
        t={en}
        language="en"
        run={aRun()}
        exceptions={[]}
        profile={approver}
        review={{ ...REVIEW, items: [] }}
      />,
    );
    expect(markup).toContain(en('admin.payrollRun.approve'));
    expect(markup).not.toContain('name="reviewDigest"');
  });
});

describe('a Jordan exception in words', () => {
  const raised = {
    ...anException(),
    exceptionCode: 'jo_statutory_profile_missing',
    detail: { message: 'Record the profile.', messageAr: 'سجّل الملف.' },
  };

  it('shows the pack’s own sentence in the reader’s language, never the raw key', () => {
    expect(exceptionReason(en, 'en', raised)).toBe('Record the profile.');
    expect(exceptionReason(ar, 'ar', raised)).toBe('سجّل الملف.');
  });

  it('still uses the catalogue for Payroll’s own codes', () => {
    expect(exceptionReason(en, 'en', anException())).toBe(
      en('payroll.exception.compensation_missing'),
    );
  });
});
