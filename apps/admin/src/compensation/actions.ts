'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, many, text } from '../shell/form-data';
import { finish } from '../shell/form-result';

/**
 * Deciding pay changes from the Compensation screen (walkthrough 2 Dec, F22).
 *
 * The demo company had 72 salary lines waiting for a decision and no button anywhere to give one.
 * Each decision is Compensation's own `compensation.decide`, behind `compensation.approve`, recorded
 * against the signed-in person; Compensation refuses self-approval, a second decision by the same
 * approver, and a decision on a change that is no longer pending (security review 2 Dec, H-1 and
 * M-1), whatever this screen offered.
 */

const SUBJECT_KINDS = new Set(['recurring', 'one_time', 'adjustment']);
const DECISIONS = new Set(['approved', 'rejected']);
/** One press decides at most a page of changes: the list is read at 200. */
const MOST_AT_ONCE = 200;

const decide = (subjectKind: string, subjectId: string, decision: string): Promise<WriteOutcome> =>
  apiSend('POST', '/compensation/approvals/decision', { subjectKind, subjectId, decision });

/** One change, approved or rejected. */
export const decideCompensation = async (form: FormData): Promise<void> => {
  const subjectKind = text(form, 'subjectKind');
  const decision = text(form, 'decision');
  const outcome =
    SUBJECT_KINDS.has(subjectKind) && DECISIONS.has(decision)
      ? await decide(subjectKind, text(form, 'subjectId'), decision)
      : ({ kind: 'failed', status: 400 } as const);
  return finish(
    outcome,
    backOf(form),
    decision === 'rejected' ? 'admin.result.payRejected' : 'admin.result.payApproved',
  );
};

/**
 * Every pending change on the list, approved one decision at a time — each is its own recorded
 * decision by this person, exactly as pressing Approve on each row would be. The first refusal is
 * what the person is told; the rest still go through.
 */
export const approveAllCompensation = async (form: FormData): Promise<void> => {
  const subjectKind = text(form, 'subjectKind');
  const subjects = many(form, 'subjectId').slice(0, MOST_AT_ONCE);
  let refused: WriteOutcome | undefined;

  if (SUBJECT_KINDS.has(subjectKind)) {
    for (const subjectId of subjects) {
      const outcome = await decide(subjectKind, subjectId, 'approved');
      if (outcome.kind !== 'ok' && refused === undefined) refused = outcome;
    }
  }

  return finish(
    refused ?? { kind: 'ok', value: undefined },
    backOf(form),
    'admin.result.payApprovedAll',
  );
};
