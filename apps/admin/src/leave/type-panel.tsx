import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import { BilingualInput, FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { PanelCancel, SidePanel } from '../shell/side-panel';
import { StepFields } from './approval-steps';
import { CAP_FIELDS, capShown, documentRuleOf } from './revise-values';
import { saveLeaveTypeSettings } from './type-settings-actions';
import { nameIn } from './type-summary';
import { DOCUMENT_RULES, unitOf } from './type-values';
import { BandFields, CarryFields } from './yearly-days';

/**
 * "Change" on a leave type (owner, 20 Dec 2026, approved mockup): everything for one type on one
 * side panel, in four parts: name and kind, days a year, rules, who approves in order. A part is
 * shown only to whoever may change it; one Save sends them all. Unit, code and pay say what the
 * type is and stay as they are.
 */

interface Props {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

export interface TypeRights {
  /** `leave.policy.manage`: name, document, days a year, rules. */
  readonly manage: boolean;
  /** `leave.policy.publish`: who approves. */
  readonly publish: boolean;
}

const Part = ({
  number,
  title,
  part,
  children,
}: {
  readonly number: number;
  readonly title: string;
  readonly part: string;
  readonly children: ReactNode;
}): ReactNode => (
  <fieldset className="flex flex-col gap-3 rounded-2xl border border-border p-4">
    <input type="hidden" name="part" value={part} />
    <legend className="px-1 text-sm font-semibold text-primary">
      {String(number)} · {title}
    </legend>
    {children}
  </fieldset>
);

const NamePart = ({
  t,
  language,
  type,
  rule,
}: Omit<Props, 'back'> & {
  readonly type: LeaveTypeView;
  readonly rule: LeavePolicyView | undefined;
}): ReactNode => (
  <Part number={1} title={t('admin.leaveSettings.part.name')} part="type">
    <BilingualInput
      name="name"
      label={t('admin.leaveSetup.typeName')}
      language={language}
      defaultValue={type.name}
    />
    <p className="text-sm">
      {t(`admin.leaveSetup.counted.${unitOf(type.unit)}`)} ·{' '}
      {t(
        type.paidTreatmentCode === 'unpaid'
          ? 'admin.leaveSetup.paidNo'
          : 'admin.leaveSetup.paidYes',
      )}
    </p>
    <SelectInput
      name="document"
      label={t('admin.leaveSetup.document')}
      choices={DOCUMENT_RULES.map((value) => ({
        value,
        label: t(`admin.leaveSetup.documentRule.${value}`),
      }))}
      defaultValue={documentRuleOf(
        rule?.limits?.attachmentRequiredBeyondMinutes,
        type.requiresAttachment,
      )}
    />
    <p className="text-xs text-muted-foreground">{t('admin.leaveEdit.fixed')}</p>
  </Part>
);

const DaysPart = ({
  t,
  rule,
}: {
  readonly t: Translate;
  readonly rule: LeavePolicyView;
}): ReactNode => (
  <Part number={2} title={t('admin.leaveSettings.part.days')} part="days">
    <p className="text-xs text-muted-foreground">{t('admin.yearly.formLead')}</p>
    <BandFields t={t} policy={rule} />
    <CarryFields t={t} policy={rule} />
  </Part>
);

const RulesPart = ({
  t,
  type,
  rule,
}: {
  readonly t: Translate;
  readonly type: LeaveTypeView;
  readonly rule: LeavePolicyView;
}): ReactNode => {
  const counted = unitOf(type.unit);
  return (
    <Part number={3} title={t('admin.leaveSettings.part.rules')} part="rules">
      <FieldRow>
        <TextInput
          name="minimumNoticeDays"
          type="number"
          inputMode="numeric"
          label={t('admin.leaveEdit.notice')}
          defaultValue={String(rule.limits?.minimumNoticeDays ?? 0)}
        />
        <TextInput
          name="maximumBackdateDays"
          type="number"
          inputMode="numeric"
          label={t('admin.leaveEdit.backdate')}
          defaultValue={String(rule.limits?.maximumBackdateDays ?? 0)}
        />
      </FieldRow>
      <FieldRow>
        {CAP_FIELDS.map((field) => (
          <TextInput
            key={field}
            name={field}
            type="number"
            inputMode="decimal"
            label={t(`admin.leaveEdit.${field}.${counted}`)}
            defaultValue={capShown(rule.limits, field, counted)}
          />
        ))}
      </FieldRow>
    </Part>
  );
};

const StepsPart = ({
  t,
  rule,
  number,
}: {
  readonly t: Translate;
  readonly rule: LeavePolicyView;
  readonly number: number;
}): ReactNode => {
  const steps = rule.approvalSteps ?? [];
  return (
    <Part number={number} title={t('admin.leaveSettings.part.steps')} part="steps">
      <StepFields t={t} steps={steps.length === 0 ? ['line_manager', 'hr'] : steps} />
      <p className="text-xs text-muted-foreground">{t('admin.leaveSettings.timeLimits')}</p>
    </Part>
  );
};

const RuleParts = ({
  t,
  type,
  rule,
  rights,
}: {
  readonly t: Translate;
  readonly type: LeaveTypeView;
  readonly rule: LeavePolicyView | undefined;
  readonly rights: TypeRights;
}): ReactNode => {
  if (rule === undefined) {
    return <p className="text-sm text-muted-foreground">{t('admin.leaveSettings.noRule')}</p>;
  }
  const daily = unitOf(type.unit) === 'days';
  return (
    <>
      <input type="hidden" name="leavePolicyId" value={rule.leavePolicyId} />
      <input type="hidden" name="ruleVersion" value={String(rule.version)} />
      {rights.manage && daily ? <DaysPart t={t} rule={rule} /> : null}
      {rights.manage ? <RulesPart t={t} type={type} rule={rule} /> : null}
      {rights.publish ? <StepsPart t={t} rule={rule} number={daily ? 4 : 3} /> : null}
    </>
  );
};

export const TypeSettingsPanel = ({
  t,
  language,
  back,
  type,
  rule,
  rights,
}: Props & {
  readonly type: LeaveTypeView;
  readonly rule: LeavePolicyView | undefined;
  readonly rights: TypeRights;
}): ReactNode => (
  <SidePanel
    label={t('admin.leaveEdit.change')}
    title={nameIn(type.name, language)}
    variant="ghost"
    closeLabel={t('admin.confirmDelete.cancel')}
    wide
  >
    <form action={saveLeaveTypeSettings} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="leaveTypeId" value={type.leaveTypeId} />
      <input type="hidden" name="typeVersion" value={String(type.version)} />
      <input type="hidden" name="unit" value={unitOf(type.unit)} />
      {rights.manage ? <NamePart {...{ t, language, type, rule }} /> : null}
      <RuleParts t={t} type={type} rule={rule} rights={rights} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">
          {t('admin.leaveEdit.save')}
        </Button>
        <PanelCancel label={t('admin.confirmDelete.cancel')} />
      </div>
      <p className="text-xs text-muted-foreground">{t('admin.leaveSettings.fromNow')}</p>
    </form>
  </SidePanel>
);
