import type { ReactNode } from 'react';
import type { PayrollGroupView } from '@work/payroll/contracts';

import { FormCard, SelectInput } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { saveOvertimeBase } from './accounts-actions';
import type { Language, Translate } from './locale';

const MANAGE = 'payroll.manage';

/**
 * Which pay an approved overtime hour is priced from (owner, 8 Dec 2026). The law (Labour Law
 * Art. 59) says "usual wage" and does not list the items, so the company chooses: every fixed
 * monthly item that is pay for work, or the basic salary alone. The hourly wage is that ÷ 30 ÷ 8.
 */
export const OvertimeForm = ({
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
  const name = group.name[language] ?? group.code;
  return (
    <FormCard
      title={`${t('admin.payrollOvertime.title')} · ${name}`}
      description={t('admin.payrollOvertime.lead')}
      action={saveOvertimeBase}
      back={`/payroll?view=setup&lang=${language}`}
      submitLabel={t('admin.payrollOvertime.submit')}
    >
      <input type="hidden" name="payrollGroupId" value={group.payrollGroupId} />
      <input type="hidden" name="version" value={String(group.version)} />
      <SelectInput
        name="overtimeBase"
        label={t('admin.payrollOvertime.base')}
        required
        defaultValue={group.overtimeBase}
        choices={[
          { value: 'fixed_pay', label: t('admin.payrollOvertime.fixedPay') },
          { value: 'basic', label: t('admin.payrollOvertime.basic') },
        ]}
      />
      {group.overtimePaidFrom === undefined ? null : (
        <p className="text-sm text-muted-foreground">
          {t('admin.payrollOvertime.paidFrom').replace('{date}', group.overtimePaidFrom)}
        </p>
      )}
    </FormCard>
  );
};
