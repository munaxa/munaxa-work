import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import {
  BilingualInput,
  FieldRow,
  FormCard,
  InlineAction,
  SelectInput,
  TextInput,
  type Choice,
} from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { today } from '../shell/page-context';

import {
  assignPolicyToCompany,
  defineLeavePolicy,
  grantEntitlement,
  publishLeaveDefinition,
} from './actions';
import { PolicySteps, StepFields } from './approval-steps';
import { ColorChip } from './palette';
import { LimitsChange, TypeChange } from './definition-edit';
import { addUsualLeaveTypes, createLeaveType } from './type-actions';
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

const nameIn = (name: { readonly en: string; readonly ar: string }, language: Language): string =>
  name[language] || name[language === 'ar' ? 'en' : 'ar'];

const TypeRow = ({
  t,
  language,
  back,
  type,
  rules,
  canPublish,
  canChange,
}: Props & {
  readonly type: LeaveTypeView;
  readonly rules: readonly LeavePolicyView[];
  readonly canPublish: boolean;
  readonly canChange: boolean;
}): ReactNode => (
  <li
    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm ${
      type.status === 'published' ? 'border-s-4 border-s-emerald-500' : 'border-s-4 border-s-border'
    }`}
  >
    <span className="flex flex-wrap items-center gap-2">
      <ColorChip label={nameIn(type.name, language)} seed={type.code} />
      <span className="text-xs text-muted-foreground">{type.code}</span>
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
          type.status === 'published'
            ? 'bg-emerald-100 text-emerald-800'
            : 'bg-muted text-muted-foreground'
        }`}
      >
        {t(`admin.value.definition.${type.status}`)}
      </span>
      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
        {t(`admin.leaveSetup.counted.${type.unit === 'hours' ? 'hours' : 'days'}`)}
      </span>
    </span>
    {canPublish && type.status === 'draft' ? (
      <InlineAction
        action={publishLeaveDefinition}
        back={back}
        fields={{ kind: 'type', id: type.leaveTypeId, expectedVersion: String(type.version) }}
        label={t('admin.leaveSetup.publish')}
      />
    ) : null}
    <TypeChange {...{ t, language, back, type, rules, canChange }} />
  </li>
);

export const TypesList = ({
  t,
  language,
  back,
  types,
  canPublish,
  canAddUsual = false,
  canChange = false,
  policies = [],
}: Props & {
  readonly types: readonly LeaveTypeView[];
  readonly canPublish: boolean;
  readonly canAddUsual?: boolean;
  readonly canChange?: boolean;
  readonly policies?: readonly LeavePolicyView[];
}): ReactNode => (
  <Card className="flex flex-col gap-3 border-t-4 border-t-primary p-6">
    <h2 className="text-lg font-semibold text-primary">{t('admin.leaveSetup.types')}</h2>
    {canAddUsual ? (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">{t('admin.leaveSetup.usualLead')}</p>
        <InlineAction
          action={addUsualLeaveTypes}
          back={back}
          fields={{}}
          label={t('admin.leaveSetup.addUsual')}
        />
      </div>
    ) : null}
    {types.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('admin.leaveSetup.noTypes')}</p>
    ) : (
      <ul className="flex flex-col gap-2">
        {types.map((type) => (
          <TypeRow
            key={type.leaveTypeId}
            {...{ t, language, back, type, canPublish, canChange }}
            rules={policies.filter((policy) => policy.leaveTypeId === type.leaveTypeId)}
          />
        ))}
      </ul>
    )}
  </Card>
);

interface PolicyAbilities {
  readonly canPublish: boolean;
  readonly canAssign: boolean;
  readonly canChange?: boolean;
  /** Each type's unit, by id, so a rule's caps are typed in days or hours. */
  readonly units?: ReadonlyMap<string, string>;
}

const PolicyRow = ({
  t,
  language,
  back,
  policy,
  canPublish,
  canAssign,
  canChange = false,
  units,
}: Props & PolicyAbilities & { readonly policy: LeavePolicyView }): ReactNode => {
  const companyWide = policy.assignments.some((assignment) => assignment.scope === 'tenant');
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>
        {nameIn(policy.name, language)}{' '}
        <span className="text-muted-foreground">({policy.code})</span> ·{' '}
        {t(`admin.value.definition.${policy.status}`)}
        {companyWide ? ` · ${t('admin.leaveSetup.companyWide')}` : ''}
      </span>
      <span className="flex gap-2">
        {canPublish && policy.status === 'draft' ? (
          <InlineAction
            action={publishLeaveDefinition}
            back={back}
            fields={{
              kind: 'policy',
              id: policy.leavePolicyId,
              expectedVersion: String(policy.version),
            }}
            label={t('admin.leaveSetup.publish')}
          />
        ) : null}
        {canAssign && policy.status === 'published' && !companyWide ? (
          <InlineAction
            action={assignPolicyToCompany}
            back={back}
            fields={{ leavePolicyId: policy.leavePolicyId, effectiveFrom: policy.effectiveFrom }}
            label={t('admin.leaveSetup.applyToCompany')}
          />
        ) : null}
      </span>
      <PolicySteps t={t} back={back} policy={policy} canChange={canPublish} />
      <LimitsChange
        {...{ t, back, policy, canChange }}
        unit={units?.get(policy.leaveTypeId) ?? 'days'}
      />
    </li>
  );
};

export const PoliciesList = ({
  policies,
  ...rest
}: Props & PolicyAbilities & { readonly policies: readonly LeavePolicyView[] }): ReactNode => (
  <Card className="flex flex-col gap-3 border-t-4 border-t-sky-500 p-6">
    <h2 className="text-lg font-semibold text-sky-800">{rest.t('admin.leaveSetup.policies')}</h2>
    {policies.length === 0 ? (
      <p className="text-sm text-muted-foreground">{rest.t('admin.leaveSetup.noPolicies')}</p>
    ) : (
      <ul className="flex flex-col gap-2">
        {policies.map((policy) => (
          <PolicyRow key={policy.leavePolicyId} {...rest} policy={policy} />
        ))}
      </ul>
    )}
  </Card>
);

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

export const PolicyForm = ({
  t,
  language,
  back,
  types,
}: Props & { readonly types: readonly Choice[] }): ReactNode => (
  <FormCard
    title={t('admin.leaveSetup.newPolicy')}
    description={t('admin.leaveSetup.newPolicyLead')}
    action={defineLeavePolicy}
    back={back}
    submitLabel={t('admin.leaveSetup.addPolicy')}
  >
    <SelectInput
      name="leaveTypeId"
      label={t('admin.leaveSetup.type')}
      choices={types}
      required
      placeholder={t('admin.form.choose')}
      hint={types.length === 0 ? t('admin.leaveSetup.needPublishedType') : undefined}
    />
    <BilingualInput name="name" label={t('admin.leaveSetup.policyName')} language={language} />
    <TextInput name="code" label={t('admin.form.code')} required dir="ltr" />
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">{t('admin.leaveSteps.title')}</span>
      <span className="text-xs text-muted-foreground">{t('admin.leaveSteps.lead')}</span>
    </div>
    <StepFields t={t} steps={['line_manager', 'hr']} />
    <TextInput
      name="effectiveFrom"
      type="date"
      label={t('admin.form.effectiveFrom')}
      required
      defaultValue={today()}
    />
  </FormCard>
);

export const EntitlementForm = ({
  t,
  back,
  types,
  jobs,
}: Props & { readonly types: readonly Choice[]; readonly jobs: readonly Choice[] }): ReactNode => (
  <FormCard
    title={t('admin.leaveSetup.grant')}
    description={t('admin.leaveSetup.grantLead')}
    action={grantEntitlement}
    back={back}
    submitLabel={t('admin.leaveSetup.grantSubmit')}
  >
    <FieldRow>
      <SelectInput
        name="employmentId"
        label={t('admin.leaveSetup.employee')}
        choices={jobs}
        required
        placeholder={t('admin.form.choose')}
      />
      <SelectInput
        name="leaveTypeId"
        label={t('admin.leaveSetup.type')}
        choices={types}
        required
        placeholder={t('admin.form.choose')}
      />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="days"
        type="number"
        label={t('admin.leaveSetup.days')}
        required
        defaultValue="14"
      />
      <TextInput
        name="onDate"
        type="date"
        label={t('admin.leaveSetup.year')}
        hint={t('admin.leaveSetup.yearHint')}
        required
        defaultValue={today()}
      />
    </FieldRow>
    <SelectInput
      name="source"
      label={t('admin.leaveSetup.source')}
      choices={['opening', 'statutory', 'adjustment'].map((value) => ({
        value,
        label: t(`admin.leaveSetup.sources.${value}`),
      }))}
      required
      defaultValue="opening"
    />
  </FormCard>
);
