import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { recordLoan } from '../../../loans/actions';
import { employmentChoices } from '../../../shell/choices';
import {
  FieldRow,
  FormCard,
  ReadOnlyNote,
  SelectInput,
  TextAreaInput,
  TextInput,
  type Choice,
} from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import type { Translate } from '../../../shell/locale';
import { pageContext, today, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Record a loan or advance' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const ScheduleFields = ({ t }: { readonly t: Translate }): ReactNode => (
  <FieldRow>
    <TextInput
      name="instalmentCount"
      type="number"
      label={t('admin.loans.instalments')}
      hint={t('admin.loans.instalmentsHint')}
      required
      defaultValue="1"
    />
    <TextInput
      name="firstPeriod"
      type="month"
      label={t('admin.loans.firstPeriod')}
      hint={t('admin.loans.capHint')}
      required
      defaultValue={today().slice(0, 7)}
    />
  </FieldRow>
);

const LoanFields = ({
  t,
  jobs,
}: {
  readonly t: Translate;
  readonly jobs: readonly Choice[];
}): ReactNode => (
  <>
    <FieldRow>
      <SelectInput
        name="employmentId"
        label={t('admin.loans.column.employee')}
        choices={jobs}
        required
        placeholder={t('admin.form.choose')}
      />
      <SelectInput
        name="kind"
        label={t('admin.loans.column.kind')}
        choices={[
          { value: 'loan', label: t('admin.loans.kind.loan') },
          { value: 'advance', label: t('admin.loans.kind.advance') },
        ]}
        required
        defaultValue="loan"
      />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="amount"
        label={t('admin.loans.column.amount')}
        required
        inputMode="decimal"
        dir="ltr"
        maxLength={20}
      />
      <TextInput
        name="currencyCode"
        label={t('admin.loans.currency')}
        required
        defaultValue="JOD"
        dir="ltr"
        maxLength={3}
      />
    </FieldRow>
    <ScheduleFields t={t} />
    <TextAreaInput name="note" label={t('admin.loans.note')} />
  </>
);

/** HR records a loan or salary advance (owner, 8 Dec 2026). Payroll deducts the instalments. */
const NewLoanPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/loans/new', searchParams);
  const { language, t, profile, back } = context;
  const canRecord = holds(profile, 'loans.loan.manage');
  const jobs = canRecord ? await employmentChoices(language) : [];

  return (
    <FormPage
      language={language}
      backHref={`/loans?lang=${language}`}
      backLabel={t('admin.loans.back')}
      title={t('admin.loans.record')}
      lead={t('admin.loans.recordLead')}
      flash={context.flash}
    >
      {canRecord ? (
        <FormCard
          title={t('admin.loans.details')}
          action={recordLoan}
          back={back}
          submitLabel={t('admin.loans.submit')}
        >
          <input type="hidden" name="lang" value={language} />
          <LoanFields t={t} jobs={jobs} />
        </FormCard>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default NewLoanPage;
