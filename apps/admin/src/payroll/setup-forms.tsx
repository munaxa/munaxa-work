import type { ReactNode } from 'react';
import type { PayrollGroupView, PayrollPeriodView } from '@work/payroll/contracts';

import { BilingualInput, FormCard, SelectInput, type Choice } from '../shell/form-kit';
import { apiRead } from '../shell/api-request';
import { holds, type SessionProfile } from '../shell/session-profile';
import { PAY_CURRENCIES } from '../compensation/setup-forms';

import type { PayrollWorkspace } from './api';
import type { Language, Translate } from './locale';
import { defineGroup, openPeriod } from './setup-actions';
import { AccountsForm } from './accounts-form';
import { ExtraSalariesForm } from './extra-salaries-form';
import { OvertimeForm } from './overtime-form';
import { LogoForm } from './logo-form';

const MANAGE = 'payroll.manage';

/** This month, the next two and the one before, as `YYYY-MM`. */
export const monthChoices = (today: Date): Choice[] =>
  [-1, 0, 1, 2].map((offset) => {
    const at = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, 1));
    const value = `${String(at.getUTCFullYear())}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
    return { value, label: value };
  });

/**
 * A payroll group (new-customer walkthrough E16): who is paid together, from which legal entity,
 * in which currency, monthly. Everyone employed by the legal entity is in it.
 */
export const GroupForm = ({
  t,
  language,
  legalEntities,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly legalEntities: readonly Choice[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  if (!holds(profile, MANAGE)) return null;
  return (
    <FormCard
      title={t('admin.payrollGroup.title')}
      description={t('admin.payrollGroup.lead')}
      action={defineGroup}
      back={`/payroll?view=setup&lang=${language}`}
      submitLabel={t('admin.payrollGroup.submit')}
    >
      <BilingualInput
        name="name"
        label={t('admin.payrollGroup.name')}
        language={language}
        defaultValue={{ en: 'Monthly staff', ar: 'الموظفون الشهريون' }}
      />
      <SelectInput
        name="legalEntityId"
        label={t('admin.payrollGroup.legalEntity')}
        hint={legalEntities.length === 0 ? t('admin.payrollGroup.noLegalEntity') : undefined}
        choices={legalEntities}
        defaultValue={legalEntities[0]?.value ?? ''}
        required
      />
      <SelectInput
        name="currencyCode"
        label={t('admin.paySetup.currency')}
        choices={PAY_CURRENCIES.map((code) => ({ value: code, label: code }))}
        defaultValue="JOD"
        required
      />
    </FormCard>
  );
};

/** Months to offer: drafts already made (opened as they are), then new ones not made yet. */
export const periodChoices = (
  periods: readonly PayrollPeriodView[],
  today: Date,
  draftLabel: string,
): Choice[] => {
  const drafts = periods
    .filter((period) => period.status === 'draft')
    .map((period) => ({
      value: `draft:${period.payrollPeriodId}:${String(period.version)}`,
      label: `${period.code} (${draftLabel})`,
    }));
  const made = new Set(periods.map((period) => period.code));
  return [...drafts, ...monthChoices(today).filter((month) => !made.has(month.value))];
};

/** Opens a month of a payroll group so it can be calculated (E16). */
export const PeriodForm = ({
  t,
  language,
  groups,
  periods,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly groups: readonly PayrollGroupView[] | undefined;
  readonly periods: readonly PayrollPeriodView[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  if (groups === undefined || groups.length === 0 || !holds(profile, MANAGE)) return null;
  const months = periodChoices(periods, new Date(), t('admin.payrollPeriod.draft'));
  return (
    <FormCard
      title={t('admin.payrollPeriod.title')}
      description={t('admin.payrollPeriod.lead')}
      action={openPeriod}
      back={`/payroll?view=setup&lang=${language}`}
      submitLabel={t('admin.payrollPeriod.submit')}
    >
      <SelectInput
        name="payrollGroupId"
        label={t('admin.payrollPeriod.group')}
        choices={groups.map((group) => ({
          value: group.payrollGroupId,
          label: group.name[language] ?? group.code,
        }))}
        defaultValue={groups[0]?.payrollGroupId ?? ''}
        required
      />
      <SelectInput
        name="month"
        label={t('admin.payrollPeriod.month')}
        choices={months}
        defaultValue={months[0]?.value ?? ''}
        required
      />
    </FormCard>
  );
};

/** The legal-entity fields the group form names them by. */
interface LegalEntityChoice {
  readonly id: string;
  readonly status: string;
  readonly registeredName: Readonly<Record<string, string>>;
}

/** The company's legal entities, for the group form; none when the reader may not read them. */
export const legalEntityChoices = async (language: Language): Promise<Choice[]> =>
  ((await apiRead<readonly LegalEntityChoice[]>('/organization/legal-entities')) ?? [])
    .filter((entity) => entity.status !== 'closed')
    .map((entity) => ({
      value: entity.id,
      label: entity.registeredName[language] ?? entity.registeredName['en'] ?? entity.id,
    }));

/** Opening a month, and a group while there is none, as the payroll screen shows them. */
export const PayrollSetup = ({
  t,
  language,
  workspace,
  legalEntities,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly workspace: Pick<PayrollWorkspace, 'groups' | 'periods'>;
  readonly legalEntities: readonly Choice[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <>
    <PeriodForm
      t={t}
      language={language}
      groups={workspace.groups}
      periods={workspace.periods?.items ?? []}
      profile={profile}
    />
    {(workspace.groups ?? []).length === 0 ? (
      <GroupForm t={t} language={language} legalEntities={legalEntities} profile={profile} />
    ) : null}
    {(workspace.groups ?? []).map((group) => (
      <AccountsForm
        key={group.payrollGroupId}
        t={t}
        language={language}
        group={group}
        profile={profile}
      />
    ))}
    {(workspace.groups ?? []).map((group) => (
      <ExtraSalariesForm
        key={`extra-${group.payrollGroupId}`}
        t={t}
        language={language}
        group={group}
        profile={profile}
      />
    ))}
    {(workspace.groups ?? []).map((group) => (
      <OvertimeForm
        key={`overtime-${group.payrollGroupId}`}
        t={t}
        language={language}
        group={group}
        profile={profile}
      />
    ))}
    <LogoForm t={t} language={language} profile={profile} />
  </>
);
