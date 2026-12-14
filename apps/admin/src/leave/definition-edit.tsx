import { ConfirmDelete } from '../shell/confirm-delete';
import { CancelChange } from '../shell/cancel-change';
import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import { BilingualInput, FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { deleteLeaveType, reviseLeaveLimits, reviseLeaveType } from './revise-actions';
import { CAP_FIELDS, capShown, documentRuleOf } from './revise-values';
import { DOCUMENT_RULES, unitOf } from './type-values';

/**
 * "Change" on a leave type and on a rule (owner ask, 6 Dec 2026). Shown only to people who hold
 * `leave.policy.manage`, which is the organisation admin and the HR manager. Unit, code and pay
 * are not here: they say what the type is, and balances already counted depend on them.
 */

interface Props {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

const Save = ({
  label,
  cancel,
}: {
  readonly label: string;
  readonly cancel: string;
}): ReactNode => (
  <div className="flex flex-wrap gap-2">
    <Button type="submit" size="sm">
      {label}
    </Button>
    <CancelChange label={cancel} />
  </div>
);

export const TypeChange = ({
  t,
  language,
  back,
  type,
  rules,
  canChange,
}: Props & {
  readonly type: LeaveTypeView;
  readonly rules: readonly LeavePolicyView[];
  readonly canChange: boolean;
}): ReactNode => {
  if (!canChange || type.status === 'superseded') return null;
  const live = rules.filter((rule) => rule.status !== 'superseded');
  const document = documentRuleOf(
    live[0]?.limits?.attachmentRequiredBeyondMinutes,
    type.requiresAttachment,
  );
  return (
    <details className="w-full text-sm">
      <summary className="cursor-pointer text-muted-foreground">
        {t('admin.leaveEdit.change')}
      </summary>
      <form action={reviseLeaveType} className="mt-2 flex flex-col gap-3">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="leaveTypeId" value={type.leaveTypeId} />
        <input type="hidden" name="expectedVersion" value={String(type.version)} />
        {live.map((rule) => (
          <input
            key={rule.leavePolicyId}
            type="hidden"
            name="rule"
            value={`${rule.leavePolicyId}:${rule.version}`}
          />
        ))}
        <BilingualInput
          name="name"
          label={t('admin.leaveSetup.typeName')}
          language={language}
          defaultValue={type.name}
        />
        <SelectInput
          name="document"
          label={t('admin.leaveSetup.document')}
          choices={DOCUMENT_RULES.map((rule) => ({
            value: rule,
            label: t(`admin.leaveSetup.documentRule.${rule}`),
          }))}
          defaultValue={document}
        />
        <p className="text-xs text-muted-foreground">{t('admin.leaveEdit.fixed')}</p>
        <Save label={t('admin.leaveEdit.save')} cancel={t('admin.confirmDelete.cancel')} />
      </form>
    </details>
  );
};

/**
 * "Delete" on a leave type (owner, 14 Dec 2026), for the same people who may change one. It asks
 * once more before it goes, and says what happens to what was already asked with the type.
 */
export const TypeDelete = ({
  t,
  back,
  type,
  canChange,
}: Props & { readonly type: LeaveTypeView; readonly canChange: boolean }): ReactNode => {
  if (!canChange || type.status === 'superseded') return null;
  return (
    <ConfirmDelete
      action={deleteLeaveType}
      fields={{ back, leaveTypeId: type.leaveTypeId, expectedVersion: String(type.version) }}
      label={t('admin.leaveEdit.delete')}
      title={t('admin.leaveEdit.deleteTitle')}
      message={t('admin.leaveEdit.deleteHint')}
      confirm={t('admin.confirmDelete.yes')}
      cancel={t('admin.confirmDelete.cancel')}
    />
  );
};

export const LimitsChange = ({
  t,
  back,
  policy,
  unit,
  canChange,
}: Omit<Props, 'language'> & {
  readonly policy: LeavePolicyView;
  readonly unit: string;
  readonly canChange: boolean;
}): ReactNode => {
  if (!canChange || policy.status === 'superseded') return null;
  const counted = unitOf(unit);
  return (
    <details className="w-full text-sm">
      <summary className="cursor-pointer text-muted-foreground">
        {t('admin.leaveEdit.limits')}
      </summary>
      <form action={reviseLeaveLimits} className="mt-2 flex flex-col gap-3">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="leavePolicyId" value={policy.leavePolicyId} />
        <input type="hidden" name="expectedVersion" value={String(policy.version)} />
        <input type="hidden" name="unit" value={counted} />
        <FieldRow>
          {CAP_FIELDS.map((field) => (
            <TextInput
              key={field}
              name={field}
              type="number"
              inputMode="decimal"
              label={t(`admin.leaveEdit.${field}.${counted}`)}
              defaultValue={capShown(policy.limits, field, counted)}
            />
          ))}
        </FieldRow>
        <FieldRow>
          <TextInput
            name="minimumNoticeDays"
            type="number"
            inputMode="numeric"
            label={t('admin.leaveEdit.notice')}
            defaultValue={String(policy.limits?.minimumNoticeDays ?? 0)}
          />
          <TextInput
            name="maximumBackdateDays"
            type="number"
            inputMode="numeric"
            label={t('admin.leaveEdit.backdate')}
            defaultValue={String(policy.limits?.maximumBackdateDays ?? 0)}
          />
        </FieldRow>
        <p className="text-xs text-muted-foreground">{t('admin.leaveEdit.limitsHint')}</p>
        <Save label={t('admin.leaveEdit.save')} cancel={t('admin.confirmDelete.cancel')} />
      </form>
    </details>
  );
};
