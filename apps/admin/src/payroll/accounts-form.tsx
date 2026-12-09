import type { ReactNode } from 'react';
import type { PayrollGroupView } from '@work/payroll/contracts';

import { FieldRow, FormCard, TextInput } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { saveAccounts } from './accounts-actions';
import type { Language, Translate } from './locale';

const MANAGE = 'payroll.manage';

/** One account code: left to right, 64 characters; required unless it carries a fallback hint. */
const code = (
  field: string,
  label: string,
  value: string | undefined,
  hint?: string,
): ReactNode => (
  <TextInput
    name={field}
    label={label}
    defaultValue={value ?? ''}
    dir="ltr"
    maxLength={64}
    required={hint === undefined}
    {...(hint === undefined ? {} : { hint })}
  />
);

/**
 * The account codes a pay group's finalized runs book to (owner pick, 8 Dec 2026): salaries
 * expense, the employer's Social Security cost, Social Security payable, income tax payable, other
 * deductions and net salaries payable. The accountant sets them once; the payroll journal download
 * then carries the company's own account numbers.
 */
export const AccountsForm = ({
  t,
  language,
  group,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly group: PayrollGroupView;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  if (!holds(profile, MANAGE)) return null;
  const accounts = group.accounts;
  const name = group.name[language] ?? group.code;
  return (
    <FormCard
      title={`${t('admin.payrollAccounts.title')} · ${name}`}
      description={t('admin.payrollAccounts.lead')}
      action={saveAccounts}
      back={`/payroll?view=setup&lang=${language}`}
      submitLabel={t('admin.payrollAccounts.submit')}
    >
      <input type="hidden" name="payrollGroupId" value={group.payrollGroupId} />
      <input type="hidden" name="version" value={String(group.version)} />
      <FieldRow>
        {code('expenseAccount', t('admin.payrollAccounts.expense'), accounts.expenseAccount)}
        {code(
          'employerCostAccount',
          t('admin.payrollAccounts.employerCost'),
          accounts.employerCostAccount,
          t('admin.payrollAccounts.employerCostHint'),
        )}
      </FieldRow>
      <FieldRow>
        {code(
          'socialSecurityPayableAccount',
          t('admin.payrollAccounts.socialSecurityPayable'),
          accounts.socialSecurityPayableAccount,
          t('admin.payrollAccounts.payableHint'),
        )}
        {code(
          'taxPayableAccount',
          t('admin.payrollAccounts.taxPayable'),
          accounts.taxPayableAccount,
          t('admin.payrollAccounts.payableHint'),
        )}
      </FieldRow>
      <FieldRow>
        {code('deductionAccount', t('admin.payrollAccounts.deductions'), accounts.deductionAccount)}
        {code('payableAccount', t('admin.payrollAccounts.payable'), accounts.payableAccount)}
      </FieldRow>
    </FormCard>
  );
};
