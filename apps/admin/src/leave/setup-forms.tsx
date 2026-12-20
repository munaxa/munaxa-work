import type { ReactNode } from 'react';

import { BilingualInput, FieldRow, FormCard, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { StepFields } from './approval-steps';
import { createLeaveType } from './type-actions';
import { DOCUMENT_RULES, UNITS } from './type-values';

/**
 * The forms of the leave set-up screen (C-2): types, policies, and the days people start with.
 *
 * Leave needs three things before anybody can ask for a day off: a published type, a published
 * policy applied to the people concerned, and an entitlement. The walkthrough found these reachable
 * only by API calls; each is now one form here, and each list shows what is still a draft and offers
 * the one button that moves it on.
 */

interface Props {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

export const TypeForm = ({ t, language, back }: Props): ReactNode => (
  <FormCard
    title={t('admin.leaveSetup.newType')}
    description={t('admin.leaveSetup.newTypeOneStep')}
    action={createLeaveType}
    back={back}
    submitLabel={t('admin.leaveSetup.addType')}
  >
    <BilingualInput name="name" label={t('admin.leaveSetup.typeName')} language={language} />
    <FieldRow>
      <SelectInput
        name="unit"
        label={t('admin.leaveSetup.unit')}
        choices={UNITS.map((unit) => ({
          value: unit,
          label: t(`admin.leaveSetup.unitOf.${unit}`),
        }))}
        required
        defaultValue="days"
      />
      <SelectInput
        name="paidTreatmentCode"
        label={t('admin.leaveSetup.paid')}
        choices={[
          { value: 'paid', label: t('admin.leaveSetup.paidYes') },
          { value: 'unpaid', label: t('admin.leaveSetup.paidNo') },
        ]}
        required
        defaultValue="paid"
      />
      <SelectInput
        name="document"
        label={t('admin.leaveSetup.document')}
        choices={DOCUMENT_RULES.map((rule) => ({
          value: rule,
          label: t(`admin.leaveSetup.documentRule.${rule}`),
        }))}
        required
        defaultValue="none"
      />
    </FieldRow>
    <TypeSteps t={t} />
  </FormCard>
);

const TypeSteps = ({ t }: { readonly t: Translate }): ReactNode => (
  <>
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">{t('admin.leaveSteps.title')}</span>
      <span className="text-xs text-muted-foreground">{t('admin.leaveSteps.lead')}</span>
    </div>
    <StepFields t={t} steps={['line_manager', 'hr']} />
    <TextInput
      name="code"
      label={t('admin.form.code')}
      hint={t('admin.leaveSetup.codeOptionalHint')}
      dir="ltr"
    />
  </>
);
