import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import { InlineAction } from '../shell/form-kit';
import { translator as adminTranslator, type Language } from '../shell/locale';

import { approveAllCompensation, decideCompensation } from './actions';

/**
 * Approve and Reject on a pay change still waiting for a decision (F22), and one button to approve
 * every one on the list. Shown only to somebody holding `compensation.approve`; Compensation
 * decides, and refuses self-approval.
 */

export type SubjectKind = 'recurring' | 'one_time' | 'adjustment';

export interface Approval {
  readonly back: string;
  readonly language: Language;
}

export const DecideCell = ({
  approval,
  kind,
  subjectId,
  state,
}: {
  readonly approval: Approval | undefined;
  readonly kind: SubjectKind;
  readonly subjectId: string;
  readonly state: string;
}): ReactNode => {
  if (approval === undefined) return null;
  if (state !== 'pending') return <td />;
  const t = adminTranslator(approval.language);
  const fields = { subjectKind: kind, subjectId };

  return (
    <td className="whitespace-nowrap">
      <span className="inline-flex gap-2">
        <InlineAction
          action={decideCompensation}
          back={approval.back}
          fields={{ ...fields, decision: 'approved' }}
          label={t('admin.pay.approve')}
          variant="default"
        />
        <InlineAction
          action={decideCompensation}
          back={approval.back}
          fields={{ ...fields, decision: 'rejected' }}
          label={t('admin.pay.reject')}
        />
      </span>
    </td>
  );
};

export const ApproveAll = ({
  approval,
  kind,
  pending,
}: {
  readonly approval: Approval | undefined;
  readonly kind: SubjectKind;
  readonly pending: readonly string[];
}): ReactNode => {
  if (approval === undefined || pending.length < 2) return null;
  const t = adminTranslator(approval.language);

  return (
    <form action={approveAllCompensation} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="back" value={approval.back} />
      <input type="hidden" name="subjectKind" value={kind} />
      {pending.map((subjectId) => (
        <input key={subjectId} type="hidden" name="subjectId" value={subjectId} />
      ))}
      <span className="text-sm">
        {t('admin.pay.waiting').replace('{count}', String(pending.length))}
      </span>
      <Button type="submit" size="sm">
        {t('admin.pay.approveAll').replace('{count}', String(pending.length))}
      </Button>
    </form>
  );
};

/** The heading cell over the Approve/Reject column, present only when the column is. */
export const DecideHeading = ({
  approval,
}: {
  readonly approval: Approval | undefined;
}): ReactNode => (approval === undefined ? null : <th className="text-start" />);
