import type { ReactNode } from 'react';
import type { PayrollRunReviewView, PayrollRunView } from '@work/payroll/contracts';

import { CheckboxInput, FormCard } from '../shell/form-kit';
import {
  Cell,
  Clear,
  Isolated,
  PayrollSection,
  Refused,
  Row,
  Rows,
  type PayrollProps,
} from './frame';
import { approvePayrollRun } from './actions';
import { count, reference } from './exact';
import type { Language } from './locale';

/**
 * What to look at before approving (independent payroll audit, 9 Dec 2026, finding 11).
 *
 * The Jordan rules mark a figure they could not fully confirm with a review code: a Social Security
 * wage worked out from this month's pay, an allowance whose treatment is not confirmed, a wage below
 * the minimum. Those codes used to show only on the one payslip somebody opened. Here the whole run
 * lists them, one row per person, each linking to the payslip, and approving asks the approver to say
 * they checked this list.
 */
export const ReviewSection = ({
  t,
  language,
  review,
  names,
}: PayrollProps & {
  readonly language: Language;
  readonly review: PayrollRunReviewView | undefined;
  readonly names?: ReadonlyMap<string, string>;
}): ReactNode => {
  const title = t('admin.payrollRun.reviewTitle');

  if (review === undefined) return <Refused t={t} title={title} />;
  if (review.items.length === 0) {
    return <Clear t={t} title={title} message="admin.payrollRun.reviewNone" />;
  }

  return (
    <PayrollSection
      title={title}
      description={
        <>
          {t('admin.payrollRun.reviewLead')} <Isolated>{count(review.items.length)}</Isolated>
        </>
      }
    >
      <Rows headings={[t('payroll.label.employment'), t('admin.payrollRun.reviewPoints')]}>
        {review.items.map((item) => (
          <Row key={item.payrollResultId}>
            <Cell>
              <a
                href={`/payroll/results/${item.payrollResultId}?lang=${language}`}
                className="underline underline-offset-4"
              >
                <Isolated>{names?.get(item.employmentId) ?? reference(item.employmentId)}</Isolated>
              </a>
            </Cell>
            <Cell>
              <ul className="list-disc ps-4">
                {item.codes.map((code) => (
                  <li key={code}>{reviewText(t, code)}</li>
                ))}
              </ul>
            </Cell>
          </Row>
        ))}
      </Rows>
    </PayrollSection>
  );
};

/** A review code in words; a code the catalogue does not know yet is shown as it is. */
const reviewText = (t: PayrollProps['t'], code: string): string => {
  const key = `payroll.review.${code}`;
  const text = t(key);
  return text === key ? code : text;
};

/**
 * Approving a run that has points to review: one box to tick and the digest of the list shown, so
 * an approval made before a recalculation changed the list is refused rather than carried over.
 */
export const ApproveWithReview = ({
  t,
  language,
  run,
  review,
  back,
}: PayrollProps & {
  readonly language: Language;
  readonly run: PayrollRunView;
  readonly review: PayrollRunReviewView;
  readonly back: string;
}): ReactNode => (
  <FormCard
    title={t('admin.payrollRun.approve')}
    description={t('admin.payrollRun.reviewApproveLead')}
    action={approvePayrollRun}
    back={back}
    submitLabel={t('admin.payrollRun.approve')}
  >
    <input type="hidden" name="payrollRunId" value={run.payrollRunId} />
    <input type="hidden" name="payrollPeriodId" value={run.payrollPeriodId} />
    <input type="hidden" name="lang" value={language} />
    <input type="hidden" name="reviewDigest" value={review.digest} />
    <CheckboxInput name="reviewed" label={t('admin.payrollRun.reviewConfirm')} />
  </FormCard>
);
