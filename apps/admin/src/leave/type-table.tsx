import type { ReactNode } from 'react';
import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import { InlineAction } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { assignPolicyToCompany, publishLeaveDefinition } from './actions';
import { TypeDelete } from './definition-edit';
import { TypeSettingsPanel, type TypeRights } from './type-panel';
import { approversOf, daysAYear, nameIn, otherName, ruleOfType, rulesText } from './type-summary';
import { unitOf } from './type-values';

/**
 * Settings › Leave as one table (owner, 20 Dec 2026, approved mockup): one row a leave type with
 * how it is counted, days a year, who approves, its rules and whether it is in use; Change opens
 * the type's side panel and Delete asks first. The old Leave types and Policies tabs are gone.
 */

interface Props {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

/** Publishing a draft needs `leave.policy.publish`; applying a rule to the company, `manage`. */
type TableRights = TypeRights;

const TH = 'px-3 py-2.5 text-start text-xs font-semibold text-muted-foreground';
const TD = 'px-3 py-3 align-top';
const COLUMNS = ['type', 'counted', 'days', 'approvers', 'rules', 'status', 'actions'] as const;

const Approvers = ({ steps }: { readonly steps: readonly string[] }): ReactNode => (
  <span className="flex flex-wrap items-center gap-1">
    {steps.map((step, index) => (
      <span key={`${step}-${String(index)}`} className="flex items-center gap-1">
        {index === 0 ? null : <span aria-hidden="true">→</span>}
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
          {step}
        </span>
      </span>
    ))}
  </span>
);

const statusOf = (type: LeaveTypeView, rule: LeavePolicyView | undefined): string => {
  if (type.status !== 'published') return type.status;
  return rule?.status === 'published' ? 'inUse' : 'noRule';
};

const STATUS_TONE: Readonly<Record<string, string>> = {
  inUse: 'bg-emerald-100 text-emerald-800',
  draft: 'bg-amber-100 text-amber-800',
  noRule: 'bg-amber-100 text-amber-800',
};

const Publish = ({
  t,
  back,
  type,
  rule,
}: Omit<Props, 'language'> & {
  readonly type: LeaveTypeView;
  readonly rule: LeavePolicyView | undefined;
}): ReactNode => {
  if (type.status === 'draft') {
    return (
      <InlineAction
        action={publishLeaveDefinition}
        back={back}
        fields={{ kind: 'type', id: type.leaveTypeId, expectedVersion: String(type.version) }}
        label={t('admin.leaveSetup.publish')}
      />
    );
  }
  if (rule?.status === 'draft') {
    return (
      <InlineAction
        action={publishLeaveDefinition}
        back={back}
        fields={{ kind: 'policy', id: rule.leavePolicyId, expectedVersion: String(rule.version) }}
        label={t('admin.leaveSetup.publish')}
      />
    );
  }
  return null;
};

const CompanyWide = ({
  t,
  back,
  rule,
}: Omit<Props, 'language'> & { readonly rule: LeavePolicyView | undefined }): ReactNode =>
  rule?.status === 'published' &&
  !rule.assignments.some((assignment) => assignment.scope === 'tenant') ? (
    <InlineAction
      action={assignPolicyToCompany}
      back={back}
      fields={{ leavePolicyId: rule.leavePolicyId, effectiveFrom: rule.effectiveFrom }}
      label={t('admin.leaveSetup.applyToCompany')}
    />
  ) : null;

const Status = ({
  t,
  back,
  type,
  rule,
  rights,
}: Omit<Props, 'language'> & {
  readonly type: LeaveTypeView;
  readonly rule: LeavePolicyView | undefined;
  readonly rights: TableRights;
}): ReactNode => {
  const status = statusOf(type, rule);
  return (
    <span className="flex flex-col items-start gap-1">
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[status] ?? 'bg-muted text-muted-foreground'}`}
      >
        {t(`admin.leaveSettings.status.${status}`)}
      </span>
      {rights.publish ? <Publish {...{ t, back, type, rule }} /> : null}
      {rights.manage ? <CompanyWide {...{ t, back, rule }} /> : null}
    </span>
  );
};

const TypeLine = ({
  t,
  language,
  back,
  type,
  rule,
  rights,
}: Props & {
  readonly type: LeaveTypeView;
  readonly rule: LeavePolicyView | undefined;
  readonly rights: TableRights;
}): ReactNode => (
  <tr className="border-t border-border">
    <td className={TD}>
      <span className="block font-semibold">{nameIn(type.name, language)}</span>
      <span className="block text-xs text-muted-foreground">{otherName(type.name, language)}</span>
    </td>
    <td className={TD}>{t(`admin.leaveSettings.unit.${unitOf(type.unit)}`)}</td>
    <td className={TD}>{daysAYear(t, type, rule)}</td>
    <td className={TD}>
      <Approvers steps={approversOf(t, rule)} />
    </td>
    <td className={TD}>{rulesText(t, type, rule)}</td>
    <td className={TD}>
      <Status {...{ t, back, type, rule, rights }} />
    </td>
    <td className={`${TD} whitespace-nowrap`}>
      <span className="flex flex-wrap items-center gap-1">
        {rights.manage || rights.publish ? (
          <TypeSettingsPanel {...{ t, language, back, type, rule, rights }} />
        ) : null}
        <TypeDelete {...{ t, language, back, type }} canChange={rights.manage} />
      </span>
    </td>
  </tr>
);

export const LeaveTypeTable = ({
  types,
  rules,
  rights,
  ...props
}: Props & {
  readonly types: readonly LeaveTypeView[];
  readonly rules: readonly LeavePolicyView[];
  readonly rights: TableRights;
}): ReactNode => {
  const shown = types.filter((type) => type.status !== 'superseded');
  if (shown.length === 0) {
    return <p className="text-sm text-muted-foreground">{props.t('admin.leaveSetup.noTypes')}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <th key={column} className={TH}>
                {column === 'actions' ? '' : props.t(`admin.leaveSettings.column.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((type) => (
            <TypeLine
              key={type.leaveTypeId}
              {...props}
              type={type}
              rule={ruleOfType(type, rules)}
              rights={rights}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};
