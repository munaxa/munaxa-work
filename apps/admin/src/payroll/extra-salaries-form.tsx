import type { ReactNode } from 'react';
import type { PayrollGroupView } from '@work/payroll/contracts';

import { FormCard, SelectInput } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { saveExtraSalaries } from './accounts-actions';
import type { Language, Translate } from './locale';

const MANAGE = 'payroll.manage';

/**
 * "We pay a 13th salary or more" (owner, 12 Dec 2026; ADR-0100). With one extra salary a year,
 * Social Security is taken on basic × 13 ÷ 12 for anybody whose yearly Social Security wage HR has
 * not recorded; a wage HR records on the payroll profile still wins.
 */
export const ExtraSalariesForm = ({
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
      title={`${t('admin.payrollExtraSalaries.title')} · ${name}`}
      description={t('admin.payrollExtraSalaries.lead')}
      action={saveExtraSalaries}
      back={`/payroll?view=setup&lang=${language}`}
      submitLabel={t('admin.payrollExtraSalaries.submit')}
    >
      <input type="hidden" name="payrollGroupId" value={group.payrollGroupId} />
      <input type="hidden" name="version" value={String(group.version)} />
      <SelectInput
        name="extraSalariesPerYear"
        label={t('admin.payrollExtraSalaries.count')}
        required
        defaultValue={String(group.extraSalariesPerYear)}
        choices={[0, 1, 2, 3, 4].map((count) => ({
          value: String(count),
          label: t(`admin.payrollExtraSalaries.choice.${String(count)}`),
        }))}
      />
    </FormCard>
  );
};
