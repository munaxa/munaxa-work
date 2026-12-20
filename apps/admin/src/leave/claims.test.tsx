import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { translator, type Language } from '../shell/locale';
import { ClaimQueue, ClaimTypeForm, stepProgress } from './claims';
import { ClaimTypeCards } from './claim-type-cards';
import type { ClaimTypeView, ClaimView } from './claim-values';

/**
 * HR's overtime and reimbursement screen (ADR-0087): what waits on HR can be decided and its
 * receipt opened, the rest is only listed, and no key reaches the markup in either language.
 */

const FUEL: ClaimTypeView = {
  claimTypeId: '0190a0a0-0000-7000-8000-000000000001',
  kind: 'expense',
  code: 'vehicle-fuel',
  name: { en: 'Vehicle fuel', ar: 'وقود المركبة' },
  approvalSteps: ['line_manager', 'hr'],
  attachmentRequired: true,
  currency: 'JOD',
  active: true,
  version: 1,
};

const claim = (over: Partial<ClaimView>): ClaimView => ({
  claimId: '0190a0a0-0000-7000-8000-0000000000c1',
  employmentId: 'job-1',
  claimTypeId: FUEL.claimTypeId,
  kind: 'expense',
  typeName: FUEL.name,
  workDate: '2026-06-10',
  amount: '12.500',
  currency: 'JOD',
  state: 'pending_approval',
  approvalSteps: ['line_manager', 'hr'],
  awaiting: 'hr',
  hasDocument: true,
  documents: [
    {
      attachmentId: '0190a0a0-0000-7000-8000-0000000000d1',
      fileName: 'receipt.pdf',
      mediaType: 'application/pdf',
    },
  ],
  requestedAt: '2026-06-10T08:00:00.000Z',
  version: 2,
  decisions: [],
  ...over,
});

const OVERTIME: ClaimView = {
  claimId: '0190a0a0-0000-7000-8000-0000000000c2',
  employmentId: 'job-1',
  claimTypeId: 'overtime-type',
  kind: 'overtime',
  workDate: '2026-06-14',
  startTime: '17:00',
  endTime: '19:30',
  minutes: 150,
  state: 'pending_approval',
  approvalSteps: ['line_manager', 'hr'],
  awaiting: 'line_manager',
  hasDocument: false,
  documents: [],
  requestedAt: '2026-06-14T20:00:00.000Z',
  version: 1,
  decisions: [],
};

const render = (language: Language, canDecide: boolean): string => {
  const shared = { t: translator(language), language, back: `/leave/claims?lang=${language}` };
  return renderToStaticMarkup(
    <>
      <ClaimQueue
        {...shared}
        canDecide={canDecide}
        names={new Map([['job-1', 'Hiba Saeed']])}
        claims={[claim({}), OVERTIME]}
      />
      <ClaimTypeCards {...shared} types={[FUEL]} kinds={['expense']} canManage />
      <ClaimTypeForm {...shared} />
    </>,
  );
};

describe('the overtime and reimbursement screen', () => {
  it('lets HR decide what waits on HR, and open its document', () => {
    const markup = render('en', true);

    expect(markup).toContain('Hiba Saeed');
    expect(markup).toContain('12.500 JOD');
    expect(markup).toContain('17:00 to 19:30');
    expect(markup).toContain('href="/leave/claims/0190a0a0-0000-7000-8000-0000000000c1/document"');
    expect(markup.match(/name="decision"/g)).toHaveLength(2);
  });

  it('shows where each step of a claim stands, like leave', () => {
    const t = translator('en');
    const managerApproved = claim({
      decisions: [
        { step: 'line_manager', decision: 'approved', decidedAt: '2026-06-11T09:00:00.000Z' },
      ],
    });
    expect(stepProgress(t, managerApproved)).toBe(
      'Direct manager approved (2026-06-11), then HR officer waiting now',
    );
    expect(stepProgress(t, OVERTIME)).toBe('Direct manager waiting now, then HR officer not yet');
    const rejected = claim({
      state: 'rejected',
      decisions: [
        { step: 'line_manager', decision: 'rejected', decidedAt: '2026-06-11T09:00:00.000Z' },
      ],
    });
    expect(stepProgress(t, rejected)).toBe(
      'Direct manager rejected (2026-06-11), then HR officer not needed',
    );
    expect(render('en', true)).toContain('Approvals:');
  });

  it('only lists claims for someone who cannot approve', () => {
    expect(render('en', false)).not.toContain('name="decision"');
  });

  it.each(['en', 'ar'] as const)('leaves no key in the %s markup', (language) => {
    expect(render(language, true)).not.toMatch(/admin\.(claims|leaveSteps|leaveDecision)\./);
  });
});
