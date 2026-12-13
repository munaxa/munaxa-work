import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import type { ClaimTypeView } from '../leave/claim-values';
import { apiRead } from '../shell/api-request';
import type { Language, Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

/**
 * Settings > Approval workflows (redesigned, owner 13 Dec 2026): every approval the company runs,
 * one row each, with its steps as a chain.
 *
 * Leave and claims keep their steps on the leave rule and the claim type, and those are what is
 * shown and changed here. Punch fixes, pay changes, payroll runs and letters follow fixed rules in
 * their own modules (separation of duties): they are shown, read only, so the page is the whole
 * picture. Time limits per step are not kept anywhere yet, so none is shown.
 */

export type FlowArea = 'leave' | 'claims' | 'attendance' | 'pay' | 'company';

export interface Flow {
  readonly key: string;
  readonly title: string;
  readonly area: FlowArea;
  /** Who decides, in order, as display labels. */
  readonly steps: readonly string[];
  /** The leave rule behind a leave flow, whose steps this page may change. */
  readonly policy?: LeavePolicyView;
  /** Where the steps are changed when not on this page. */
  readonly changeHref?: string;
  /** Set by a fixed rule rather than by the company. */
  readonly fixed?: string;
}

interface Paged<TItem> {
  readonly items: readonly TItem[];
}

const itemsOf = <TItem>(answer: Paged<TItem> | readonly TItem[] | undefined): readonly TItem[] =>
  answer === undefined ? [] : Array.isArray(answer) ? answer : (answer as Paged<TItem>).items;

const named = (
  name: { readonly en?: string; readonly ar?: string } | undefined,
  language: Language,
): string => (language === 'ar' ? name?.ar : name?.en) ?? name?.en ?? name?.ar ?? '';

const stepLabels = (t: Translate, steps: readonly string[]): readonly string[] =>
  steps.map((step) => t(`admin.leaveSteps.step.${step}`));

const leaveFlows = (
  t: Translate,
  language: Language,
  types: readonly LeaveTypeView[],
  policies: readonly LeavePolicyView[],
): readonly Flow[] =>
  policies
    .filter((policy) => policy.status === 'published')
    .map((policy) => {
      const type = types.find((one) => one.leaveTypeId === policy.leaveTypeId);
      const steps = policy.approvalSteps ?? [];
      return {
        key: `leave-${policy.leavePolicyId}`,
        title: named(type?.name ?? policy.name, language),
        area: 'leave' as const,
        steps:
          steps.length === 0
            ? [t('admin.flows.anyApprover').replace('{count}', String(policy.approvalsRequired))]
            : stepLabels(t, steps),
        policy,
      };
    });

const claimFlows = (
  t: Translate,
  language: Language,
  types: readonly ClaimTypeView[],
): readonly Flow[] =>
  types
    .filter((type) => type.active)
    .map((type) => ({
      key: `claim-${type.claimTypeId}`,
      title: named(type.name, language),
      area: 'claims' as const,
      steps: stepLabels(t, type.approvalSteps),
      changeHref: `/payroll/expenses?view=types&lang=${language}`,
    }));

/** The approvals whose steps are fixed by rule, always present. */
const fixedFlows = (t: Translate, language: Language): readonly Flow[] => [
  {
    key: 'punch-fix',
    title: t('admin.flows.fixed.punch.title'),
    area: 'attendance',
    steps: [t('admin.leaveSteps.step.hr')],
    fixed: t('admin.flows.fixed.punch.rule'),
  },
  {
    key: 'pay-change',
    title: t('admin.flows.fixed.pay.title'),
    area: 'pay',
    steps: [t('admin.flows.fixed.pay.step')],
    fixed: t('admin.flows.fixed.pay.rule'),
  },
  {
    key: 'payroll-run',
    title: t('admin.flows.fixed.payroll.title'),
    area: 'pay',
    steps: [t('admin.flows.fixed.payroll.step')],
    fixed: t('admin.flows.fixed.payroll.rule'),
  },
  {
    key: 'letters',
    title: t('admin.flows.fixed.letters.title'),
    area: 'company',
    steps: [t('admin.leaveSteps.step.hr')],
    fixed: t('admin.flows.fixed.letters.rule'),
    changeHref: `/letters?view=types&lang=${language}`,
  },
];

export const loadFlows = async (
  t: Translate,
  language: Language,
  profile: SessionProfile | undefined,
): Promise<readonly Flow[]> => {
  const leave = ['leave.read', 'leave.policy.manage', 'leave.policy.publish'].some((one) =>
    holds(profile, one),
  );
  const [types, policies, claimTypes] = await Promise.all([
    leave ? apiRead<Paged<LeaveTypeView>>('/leave/types') : Promise.resolve(undefined),
    leave ? apiRead<Paged<LeavePolicyView>>('/leave/policies') : Promise.resolve(undefined),
    apiRead<readonly ClaimTypeView[]>('/leave/claim-types'),
  ]);
  return [
    ...leaveFlows(t, language, itemsOf(types), itemsOf(policies)),
    ...claimFlows(t, language, itemsOf(claimTypes)),
    ...fixedFlows(t, language),
  ];
};
