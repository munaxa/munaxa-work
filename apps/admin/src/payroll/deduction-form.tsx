import type { ReactNode } from 'react';
import type { PayrollGroupView } from '@work/payroll/contracts';

import { BilingualInput, FieldRow, FormCard, SelectInput, TextInput } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { defineDeduction } from './actions';
import { DEDUCTION_SOURCES } from './currency';
import type { Language, Translate } from './locale';

/** Adding a deduction to one, several or all pay groups (Settings > Pay > Deductions). */

const MANAGE = 'payroll.manage';

/** How much: a fixed amount in the group's currency, or a percentage of gross pay. */
const MeasureFields = ({
  t,
  currencyCode,
}: {
  readonly t: Translate;
  readonly currencyCode: string;
}): ReactNode => (
  <FieldRow>
    <TextInput
      name="amount"
      label={`${t('admin.payrollDeduction.amount')} (${currencyCode})`}
      hint={t('admin.payrollDeduction.amountHint')}
      inputMode="decimal"
      dir="ltr"
    />
    <TextInput
      name="percent"
      label={t('admin.payrollDeduction.percent')}
      hint={t('admin.payrollDeduction.percentHint')}
      inputMode="decimal"
      dir="ltr"
    />
  </FieldRow>
);

const DeductionFields = ({
  t,
  language,
  currencyCode,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly currencyCode: string;
}): ReactNode => (
  <>
    <FieldRow>
      <BilingualInput
        name="name"
        label={t('admin.payrollDeduction.name')}
        language={language}
        required
      />
      <TextInput
        name="code"
        label={t('admin.payrollDeduction.code')}
        hint={t('admin.payrollDeduction.codeHint')}
        required
        dir="ltr"
      />
    </FieldRow>
    <FieldRow>
      <KindInput t={t} />
      <SelectInput
        name="basis"
        label={t('admin.payrollDeduction.basis')}
        required
        choices={[
          { value: 'fixed_amount', label: t('admin.payrollDeduction.fixed') },
          { value: 'basis_points_of_gross', label: t('admin.payrollDeduction.percentOfGross') },
        ]}
      />
    </FieldRow>
    <MeasureFields t={t} currencyCode={currencyCode} />
  </>
);

/**
 * The deduction's kind, typed by HR (owner test 20 Dec 2026: "don't limit the kind to predefined").
 * The usual kinds are offered as suggestions; anything else is kept as typed and treated as a
 * voluntary deduction, taken after tax and social security.
 */
const KindInput = ({ t }: { readonly t: Translate }): ReactNode => (
  <label className="flex flex-col gap-1 text-sm">
    <span className="font-medium">{t('admin.payrollDeduction.source')}</span>
    <input
      name="kind"
      list="deduction-kinds"
      required
      maxLength={60}
      className="h-10 rounded-lg border border-border bg-background px-3"
    />
    <datalist id="deduction-kinds">
      {DEDUCTION_SOURCES.map((value) => (
        <option key={value} value={t(`admin.payrollDeduction.sources.${value}`)} />
      ))}
    </datalist>
    <span className="text-xs text-muted-foreground">{t('admin.payrollDeduction.kindHint')}</span>
  </label>
);

/** Which pay groups the deduction applies to: one, several or all (owner test 20 Dec 2026). */
const GroupChoice = ({
  t,
  language,
  groups,
  current,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly groups: readonly PayrollGroupView[];
  readonly current: string;
}): ReactNode =>
  groups.length < 2 ? (
    <input type="hidden" name="payrollGroupId" value={current} />
  ) : (
    <fieldset className="flex flex-col gap-2 text-sm">
      <legend className="font-medium">{t('admin.payrollDeduction.groups')}</legend>
      {groups.map((one) => (
        <label key={one.payrollGroupId} className="flex items-center gap-2">
          <input
            type="checkbox"
            name="payrollGroupId"
            value={one.payrollGroupId}
            defaultChecked={one.payrollGroupId === current}
          />
          {one.name[language] ?? one.name['en'] ?? one.code}
        </label>
      ))}
    </fieldset>
  );

/** Adding a deduction everyone in the chosen pay groups has taken, such as union dues. */
export const DeductionForm = ({
  t,
  language,
  group,
  groups = [],
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly group: PayrollGroupView | undefined;
  readonly groups?: readonly PayrollGroupView[];
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  if (group === undefined || !holds(profile, MANAGE)) return null;
  const currencyCode = group.permittedCurrencies[0] ?? 'JOD';

  return (
    <FormCard
      title={t('admin.payrollDeduction.title')}
      description={t('admin.payrollDeduction.lead')}
      action={defineDeduction}
      back={`/payroll?view=setup&lang=${language}`}
      submitLabel={t('admin.payrollDeduction.save')}
    >
      <GroupChoice {...{ t, language, groups }} current={group.payrollGroupId} />
      <input type="hidden" name="currencyCode" value={currencyCode} />
      <DeductionFields t={t} language={language} currencyCode={currencyCode} />
    </FormCard>
  );
};
