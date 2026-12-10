import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CorrectionView } from '@work/attendance/contracts';

import { CorrectionDecision, WaitingRequests } from './correction-decision';

/** HR deciding an employee's request to fix a missed punch (owner, 10 Dec 2026). */
const asked: CorrectionView = {
  correctionId: '019e1a8e-6480-7000-87bf-e65448d90642',
  employmentId: '019e1a8e-6480-7000-87bf-e65448d90643',
  attendanceDate: '2026-12-08',
  kind: 'add_event',
  state: 'requested',
  proposedKind: 'clock_out',
  proposedOccurredAt: new Date('2026-12-08T14:05:00Z'),
  reasonCode: 'employee_request',
  justification: 'My phone had no internet at the gate.',
  requestedBy: 'user:employee',
  requestedAt: new Date('2026-12-09T05:00:00Z'),
  version: 1,
};

describe('CorrectionDecision', () => {
  it('offers Approve and Reject on a waiting request to somebody who may decide', () => {
    const html = renderToStaticMarkup(
      <WaitingRequests
        corrections={[asked]}
        language="en"
        back="/attendance"
        canDecide
        zone="Asia/Amman"
      />,
    );
    expect(html).toContain('Approve');
    expect(html).toContain('Reject');
    expect(html).toContain('My phone had no internet at the gate.');
    expect(html).toContain('17:05');
  });

  it('shows nothing to somebody who may not decide, or on a request already decided', () => {
    expect(
      renderToStaticMarkup(
        <CorrectionDecision correction={asked} language="en" back="/" canDecide={false} />,
      ),
    ).toBe('');
    expect(
      renderToStaticMarkup(
        <CorrectionDecision
          correction={{ ...asked, state: 'applied' }}
          language="ar"
          back="/"
          canDecide
        />,
      ),
    ).toBe('');
  });
});
